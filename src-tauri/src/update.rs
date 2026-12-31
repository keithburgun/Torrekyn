//! Swapping the game's own program file for a newer one. Standard library only, so it can be tested on its own:
//!   rustc --edition 2021 --test src-tauri/src/update.rs -o update-test && ./update-test
//! (.github/workflows/itch.yml does, on Windows, with a program that is really running.)
use std::path::{Path, PathBuf};

fn beside(exe: &Path, ext: &str) -> PathBuf {
    let mut name = exe.file_name().unwrap_or_default().to_os_string();
    name.push(ext);
    exe.with_file_name(name)
}

/// Is this download whole, and a Windows program?
pub fn check(bytes: &[u8], size: usize) -> Result<(), String> {
    if bytes.len() != size {
        return Err("the download is incomplete".into());
    }
    if !bytes.starts_with(b"MZ") {
        return Err("the download isn't a Windows program".into());
    }
    Ok(())
}

/// Put `bytes` where `exe` is. Windows won't overwrite a running program, but it lets it be renamed: the running one
/// steps aside, and comes back if the new one can't take its place.
pub fn swap(exe: &Path, bytes: &[u8]) -> Result<(), String> {
    let (new, old) = (beside(exe, ".new"), beside(exe, ".old"));
    std::fs::write(&new, bytes).map_err(|e| {
        let _ = std::fs::remove_file(&new);
        format!("can't write to the game's folder ({e})")
    })?;
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old).map_err(|e| {
        let _ = std::fs::remove_file(&new);
        format!("can't replace the game's file ({e})")
    })?;
    std::fs::rename(&new, exe).map_err(|e| {
        let _ = std::fs::rename(&old, exe);
        format!("can't replace the game's file ({e})")
    })
}

/// The version an update replaced: gone the next time the game starts.
pub fn clean_up(exe: &Path) {
    let _ = std::fs::remove_file(beside(exe, ".old"));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn folder(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("torrekin-update-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn replaces_a_running_program() {
        let d = folder("run");
        let exe = d.join("Torrekin.exe");
        let (from, args): (&str, &[&str]) =
            if cfg!(windows) { ("C:\\Windows\\System32\\ping.exe", &["-n", "30", "127.0.0.1"]) } else { ("/bin/sleep", &["30"]) };
        std::fs::copy(from, &exe).unwrap();
        let mut running = Command::new(&exe).args(args).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(500));
        swap(&exe, b"MZ the new version").unwrap();
        assert!(running.try_wait().unwrap().is_none(), "the old one was still running");
        assert_eq!(std::fs::read(&exe).unwrap(), b"MZ the new version");
        running.kill().unwrap();
        running.wait().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(500));
        clean_up(&exe);
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1, "nothing left over");
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_failed_swap_leaves_nothing_behind() {
        let d = folder("fail");
        assert!(swap(&d.join("not-there.exe"), b"MZ").is_err());
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 0);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn refuses_a_bad_download() {
        assert!(check(b"MZ1234", 6).is_ok());
        assert!(check(b"MZ12", 6).is_err());
        assert!(check(b"<html>", 6).is_err());
    }
}
