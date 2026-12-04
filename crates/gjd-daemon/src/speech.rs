use std::fmt::Write as _;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use gjd_core::contracts::SpeechTranscribe;
use ring::digest;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use crate::config;

pub const BUILT_IN_MODEL: &str = "ggml-base-q5_1.bin";
pub const TURBO_MODEL: &str = "ggml-large-v3-turbo-q5_0.bin";
pub const TURBO_URL: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin";
pub const TURBO_SHA256: &str = "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2";
pub const MODEL_ENV: &str = "GUIJAM_SPEECH_MODEL";
pub const TRANSCRIBE_TIMEOUT: Duration = Duration::from_secs(45);
pub const MIN_SAMPLES: usize = 17_600;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const CHUNK_BYTES: usize = 1 << 20;

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum SpeechError {
    #[error("GUIJam's speech model is missing.")]
    NoModel,
    #[error("Speech to text took longer than {0} s.")]
    Timeout(u64),
    #[error("{0}")]
    Failed(String),
}

impl From<io::Error> for SpeechError {
    fn from(error: io::Error) -> Self {
        Self::Failed(error.to_string())
    }
}

impl SpeechError {
    #[must_use]
    pub fn action(&self) -> String {
        match self {
            Self::NoModel => "Reinstall guijam, or run: npx guijam speech setup".to_owned(),
            Self::Timeout(_) | Self::Failed(_) => "Try again, or type the prompt.".to_owned(),
        }
    }
}

pub async fn transcribe_request(request: &SpeechTranscribe) -> Result<String, SpeechError> {
    let model = model_path().ok_or(SpeechError::NoModel)?;
    let wav = STANDARD
        .decode(request.audio.as_bytes())
        .map_err(|_| unreadable())?;
    let audio = samples(&wav)?;
    let language = whisper_language(&request.language).to_owned();
    let hint = request.hint.clone();
    tokio::task::spawn_blocking(move || {
        transcribe(&model, &audio, &language, &hint, TRANSCRIBE_TIMEOUT)
    })
    .await
    .map_err(|error| SpeechError::Failed(error.to_string()))?
}

fn unreadable() -> SpeechError {
    SpeechError::Failed("The recording could not be read.".to_owned())
}

fn u16_at(bytes: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?))
}

fn u32_at(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?))
}

fn whisper_format(fmt: &[u8]) -> bool {
    u16_at(fmt, 0) == Some(1)
        && u16_at(fmt, 2) == Some(1)
        && u32_at(fmt, 4) == Some(16_000)
        && u16_at(fmt, 14) == Some(16)
}

fn pcm(wav: &[u8]) -> Option<&[u8]> {
    if wav.get(..4)? != b"RIFF" || wav.get(8..12)? != b"WAVE" {
        return None;
    }
    let mut at = 12;
    let mut format = false;
    loop {
        let id = wav.get(at..at + 4)?;
        let len = usize::try_from(u32_at(wav, at + 4)?).ok()?;
        let body = wav.get(at + 8..at + 8 + len)?;
        match id {
            b"fmt " => format = whisper_format(body),
            b"data" => return format.then_some(body),
            _ => {}
        }
        at += 8 + len + (len & 1);
    }
}

pub fn samples(wav: &[u8]) -> Result<Vec<f32>, SpeechError> {
    let mut audio: Vec<f32> = pcm(wav)
        .ok_or_else(unreadable)?
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| f32::from(i16::from_le_bytes(*pair)) / 32_768.0)
        .collect();
    audio.resize(audio.len().max(MIN_SAMPLES), 0.0);
    Ok(audio)
}

#[must_use]
pub fn model_in(
    chosen: Option<PathBuf>,
    models: Option<PathBuf>,
    bin: Option<PathBuf>,
) -> Option<PathBuf> {
    [
        chosen,
        models.map(|dir| dir.join(TURBO_MODEL)),
        bin.map(|dir| dir.join(BUILT_IN_MODEL)),
    ]
    .into_iter()
    .flatten()
    .find(|path| path.is_file())
}

#[must_use]
pub fn models_dir() -> Option<PathBuf> {
    config::config_path().map(|config| config.with_file_name("models"))
}

#[must_use]
pub fn model_path() -> Option<PathBuf> {
    model_in(
        std::env::var_os(MODEL_ENV).map(PathBuf::from),
        models_dir(),
        std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(Path::to_path_buf)),
    )
}

pub fn transcribe(
    model: &Path,
    audio: &[f32],
    language: &str,
    hint: &str,
    limit: Duration,
) -> Result<String, SpeechError> {
    let deadline = Instant::now() + limit;
    whisper_rs::install_logging_hooks();
    let context = WhisperContext::new_with_params(model, WhisperContextParameters::default())
        .map_err(|_| {
            SpeechError::Failed(format!(
                "The speech model could not be loaded from {}.",
                model.display()
            ))
        })?;
    let mut state = context
        .create_state()
        .map_err(|error| SpeechError::Failed(format!("Speech to text could not start: {error}")))?;
    let mut params = FullParams::new(SamplingStrategy::BeamSearch {
        beam_size: 5,
        patience: -1.0,
    });
    let known = language == "auto" || whisper_rs::get_lang_id(language).is_some();
    params.set_language(Some(if known { language } else { "auto" }));
    if !hint.is_empty() {
        params.set_initial_prompt(hint);
    }
    params.set_no_timestamps(true);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_special(false);
    params.set_print_timestamps(false);
    let stop: Box<dyn FnMut() -> bool> = Box::new(move || Instant::now() >= deadline);
    params.set_abort_callback_safe(stop);
    if state.full(params, audio).is_err() {
        return Err(if Instant::now() >= deadline {
            SpeechError::Timeout(limit.as_secs())
        } else {
            SpeechError::Failed("Speech to text stopped before it finished.".to_owned())
        });
    }
    let text: String = state
        .as_iter()
        .filter_map(|segment| {
            segment
                .to_str_lossy()
                .ok()
                .map(std::borrow::Cow::into_owned)
        })
        .collect();
    Ok(spoken_text(&text))
}

fn hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut text, byte| {
            let _ = write!(text, "{byte:02x}");
            text
        })
}

#[must_use]
pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(digest::digest(&digest::SHA256, bytes).as_ref())
}

fn file_sha256(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let mut context = digest::Context::new(&digest::SHA256);
    let mut buffer = vec![0; CHUNK_BYTES];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            return Ok(hex(context.finish().as_ref()));
        }
        context.update(&buffer[..read]);
    }
}

fn download(
    url: &str,
    part: &Path,
    sha256: &str,
    progress: &mut dyn FnMut(u64, Option<u64>),
) -> Result<(), SpeechError> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(CONNECT_TIMEOUT))
        .build()
        .into();
    let mut response = agent.get(url).call().map_err(|error| {
        SpeechError::Failed(format!("Could not download the speech model: {error}"))
    })?;
    let total = response.body().content_length();
    let mut reader = response.body_mut().as_reader();
    let mut file = File::create(part)?;
    let mut context = digest::Context::new(&digest::SHA256);
    let mut buffer = vec![0; CHUNK_BYTES];
    let mut done = 0;
    loop {
        let read = reader.read(&mut buffer).map_err(|error| {
            SpeechError::Failed(format!("The speech model download stopped: {error}"))
        })?;
        if read == 0 {
            break;
        }
        file.write_all(&buffer[..read])?;
        context.update(&buffer[..read]);
        done += read as u64;
        progress(done, total);
    }
    file.sync_all()?;
    if hex(context.finish().as_ref()) != sha256 {
        return Err(SpeechError::Failed(
            "The downloaded speech model is damaged. Run the setup again.".to_owned(),
        ));
    }
    Ok(())
}

pub fn ensure_model(
    url: &str,
    dest: &Path,
    sha256: &str,
    progress: &mut dyn FnMut(u64, Option<u64>),
) -> Result<bool, SpeechError> {
    if dest.is_file() && file_sha256(dest)? == sha256 {
        return Ok(false);
    }
    if let Some(dir) = dest.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut part = dest.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    if let Err(error) = download(url, &part, sha256, progress) {
        let _ = fs::remove_file(&part);
        return Err(error);
    }
    fs::rename(&part, dest)?;
    Ok(true)
}

#[must_use]
pub fn whisper_language(language: &str) -> &str {
    if language == "fil" { "tl" } else { language }
}

fn annotation(inner: &str) -> bool {
    inner.len() >= 4
        && inner
            .chars()
            .all(|c| c.is_ascii_alphabetic() || c == '_' || c == ' ')
}

#[must_use]
pub fn spoken_text(stdout: &str) -> String {
    let mut kept = String::with_capacity(stdout.len());
    let mut rest = stdout;
    while let Some(open) = rest.find(['[', '(']) {
        let close = if rest[open..].starts_with('[') {
            ']'
        } else {
            ')'
        };
        kept.push_str(&rest[..open]);
        match rest[open + 1..].find(close) {
            Some(len) if annotation(&rest[open + 1..open + 1 + len]) => {
                rest = &rest[open + len + 2..];
            }
            _ => {
                kept.push_str(&rest[open..=open]);
                rest = &rest[open + 1..];
            }
        }
    }
    kept.push_str(rest);
    kept.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::{SpeechError, spoken_text, whisper_language};

    #[test]
    fn joins_lines_and_drops_annotations() {
        assert_eq!(
            spoken_text(" Make the button pill-shaped\n and a little darker.\n"),
            "Make the button pill-shaped and a little darker."
        );
        assert_eq!(spoken_text("[BLANK_AUDIO]\n"), "");
        assert_eq!(spoken_text(" (music) Make it [MUSIC] red "), "Make it red");
        assert_eq!(spoken_text("Use the [x] icon"), "Use the [x] icon");
    }

    #[test]
    fn maps_browser_languages_to_whisper_codes() {
        assert_eq!(whisper_language("fil"), "tl");
        assert_eq!(whisper_language("en"), "en");
        assert_eq!(whisper_language("ko"), "ko");
    }

    #[test]
    fn errors_read_as_sentences() {
        assert_eq!(
            SpeechError::NoModel.to_string(),
            "GUIJam's speech model is missing."
        );
    }
}

#[cfg(test)]
mod download_tests {
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::thread;

    use super::{ensure_model, sha256_hex};

    fn serve_once(body: &'static [u8]) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let url = format!("http://{}/model.bin", listener.local_addr().expect("addr"));
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().expect("accept");
            let mut reader = BufReader::new(stream.try_clone().expect("clone"));
            let mut line = String::new();
            while reader.read_line(&mut line).unwrap_or(0) > 0 && line != "\r\n" {
                line.clear();
            }
            write!(
                stream,
                "HTTP/1.1 200 OK\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                body.len()
            )
            .expect("head");
            stream.write_all(body).expect("body");
        });
        url
    }

    #[test]
    fn downloads_and_verifies_the_model() {
        let dir = tempfile::tempdir().expect("tempdir");
        let dest = dir.path().join("models").join("m.bin");
        let url = serve_once(b"model bytes");
        let mut seen = Vec::new();

        let downloaded = ensure_model(
            &url,
            &dest,
            &sha256_hex(b"model bytes"),
            &mut |done, total| {
                seen.push((done, total));
            },
        );

        assert_eq!(downloaded, Ok(true));
        assert_eq!(std::fs::read(&dest).expect("model"), b"model bytes");
        assert_eq!(seen.last(), Some(&(11, Some(11))));
        assert!(!dest.with_extension("bin.part").exists());
    }

    #[test]
    fn a_corrupt_download_leaves_nothing_behind() {
        let dir = tempfile::tempdir().expect("tempdir");
        let dest = dir.path().join("m.bin");
        let url = serve_once(b"tampered");

        let result = ensure_model(&url, &dest, &sha256_hex(b"model bytes"), &mut |_, _| {});

        assert!(result.is_err());
        assert!(!dest.exists());
        assert!(!dest.with_extension("bin.part").exists());
    }

    #[test]
    fn a_verified_model_is_not_downloaded_again() {
        let dir = tempfile::tempdir().expect("tempdir");
        let dest = dir.path().join("m.bin");
        std::fs::write(&dest, b"model bytes").expect("model");

        let result = ensure_model(
            "http://127.0.0.1:9/unreachable",
            &dest,
            &sha256_hex(b"model bytes"),
            &mut |_, _| {},
        );

        assert_eq!(result, Ok(false));
    }
}

#[cfg(test)]
mod audio_tests {
    use super::{BUILT_IN_MODEL, MIN_SAMPLES, SpeechError, TURBO_MODEL, model_in, samples};

    fn wav(rate: u32, channels: u16, bits: u16, extra: &[u8], pcm: &[i16]) -> Vec<u8> {
        let data: Vec<u8> = pcm.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = b"RIFF\0\0\0\0WAVEfmt ".to_vec();
        out.extend(16u32.to_le_bytes());
        out.extend(1u16.to_le_bytes());
        out.extend(channels.to_le_bytes());
        out.extend(rate.to_le_bytes());
        out.extend((rate * u32::from(channels) * u32::from(bits / 8)).to_le_bytes());
        out.extend((channels * bits / 8).to_le_bytes());
        out.extend(bits.to_le_bytes());
        out.extend(extra);
        out.extend(b"data");
        out.extend(u32::try_from(data.len()).expect("len").to_le_bytes());
        out.extend(data);
        out
    }

    #[test]
    fn reads_16khz_mono_pcm_and_pads_it_to_whisper_s_minimum() {
        let read = samples(&wav(16_000, 1, 16, &[], &[16_384, -32_768, 0])).expect("samples");

        assert_eq!(&read[..3], &[0.5, -1.0, 0.0]);
        assert_eq!(read.len(), MIN_SAMPLES);
        assert!(read[3..].iter().all(|s| *s == 0.0));
    }

    #[test]
    fn skips_chunks_it_does_not_need() {
        let padding = [b"FLLR".as_slice(), &3u32.to_le_bytes(), &[0, 0, 0, 0]].concat();
        let pcm = vec![8_192; MIN_SAMPLES + 5];

        let read = samples(&wav(16_000, 1, 16, &padding, &pcm)).expect("samples");

        assert_eq!(read.len(), MIN_SAMPLES + 5);
        assert_eq!(read, vec![0.25; MIN_SAMPLES + 5]);
    }

    #[test]
    fn refuses_audio_whisper_cannot_take() {
        let unreadable = Err(SpeechError::Failed(
            "The recording could not be read.".to_owned(),
        ));
        assert_eq!(samples(&wav(44_100, 1, 16, &[], &[1])), unreadable);
        assert_eq!(samples(&wav(16_000, 2, 16, &[], &[1, 1])), unreadable);
        assert_eq!(samples(&wav(16_000, 1, 8, &[], &[1])), unreadable);
        assert_eq!(samples(b"RIFF\0\0\0\0WAVEdata\x02\0\0\0\x01\0"), unreadable);
        assert_eq!(samples(b"not a wav file"), unreadable);
        let mut cut = wav(16_000, 1, 16, &[], &[1, 2, 3]);
        cut.truncate(30);
        assert_eq!(samples(&cut), unreadable);
    }

    #[test]
    fn picks_the_chosen_then_the_downloaded_then_the_built_in_model() {
        let dir = tempfile::tempdir().expect("tempdir");
        let models = dir.path().join("models");
        let bin = dir.path().join("bin");
        std::fs::create_dir_all(&models).expect("models");
        std::fs::create_dir_all(&bin).expect("bin");
        let pick = || model_in(None, Some(models.clone()), Some(bin.clone()));

        assert_eq!(pick(), None);
        std::fs::write(bin.join(BUILT_IN_MODEL), b"base").expect("base");
        assert_eq!(pick(), Some(bin.join(BUILT_IN_MODEL)));
        std::fs::write(models.join(TURBO_MODEL), b"turbo").expect("turbo");
        assert_eq!(pick(), Some(models.join(TURBO_MODEL)));
        let chosen = dir.path().join("mine.bin");
        let choose = || {
            model_in(
                Some(chosen.clone()),
                Some(models.clone()),
                Some(bin.clone()),
            )
        };
        assert_eq!(choose(), Some(models.join(TURBO_MODEL)));
        std::fs::write(&chosen, b"mine").expect("mine");
        assert_eq!(choose(), Some(chosen.clone()));
    }
}

#[cfg(test)]
mod model_tests {
    use std::path::PathBuf;
    use std::time::Duration;

    use super::{SpeechError, samples, transcribe};

    fn model() -> Option<PathBuf> {
        std::env::var_os("GUIJAM_SPEECH_MODEL").map(PathBuf::from)
    }

    fn spoken() -> Vec<f32> {
        let clip = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../tests/e2e/fixtures/spoken-prompt.wav"
        );
        samples(&std::fs::read(clip).expect("clip")).expect("samples")
    }

    #[test]
    #[ignore = "needs GUIJAM_SPEECH_MODEL pointing at a whisper.cpp model"]
    fn transcribes_a_spoken_prompt() {
        let model = model().expect("GUIJAM_SPEECH_MODEL");

        let text = transcribe(
            &model,
            &spoken(),
            "en",
            "OrderButton, button.",
            Duration::from_secs(60),
        );

        assert_eq!(text, Ok("Make it feel more premium.".to_owned()));
    }

    #[test]
    #[ignore = "needs GUIJAM_SPEECH_MODEL pointing at a whisper.cpp model"]
    fn falls_back_to_detecting_an_unknown_language() {
        let model = model().expect("GUIJAM_SPEECH_MODEL");

        let text = transcribe(&model, &spoken(), "zz", "", Duration::from_secs(60));

        assert_eq!(text, Ok("Make it feel more premium.".to_owned()));
    }

    #[test]
    #[ignore = "needs GUIJAM_SPEECH_MODEL pointing at a whisper.cpp model"]
    fn stops_at_the_time_limit() {
        let model = model().expect("GUIJAM_SPEECH_MODEL");

        let text = transcribe(&model, &spoken(), "en", "", Duration::ZERO);

        assert_eq!(text, Err(SpeechError::Timeout(0)));
    }

    #[test]
    fn a_missing_model_file_says_so() {
        let text = transcribe(
            &PathBuf::from("/nowhere/model.bin"),
            &[0.0; 16],
            "en",
            "",
            Duration::from_secs(5),
        );

        assert_eq!(
            text,
            Err(SpeechError::Failed(
                "The speech model could not be loaded from /nowhere/model.bin.".to_owned()
            ))
        );
    }
}
