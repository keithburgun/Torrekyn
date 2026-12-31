use std::io::Read;

mod update;

/// The newest Windows version: Torrekin.exe and version.json, replaced on every push to main (.github/workflows/itch.yml)
const RELEASE: &str = "https://github.com/keithburgun/Torrekyn/releases/download/windows-latest/";

fn get(file: &str) -> Result<Vec<u8>, String> {
    let resp = ureq::get(&format!("{RELEASE}{file}")).call().map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    resp.into_reader().take(500 * 1024 * 1024).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    Ok(bytes)
}

/// version.json, fetched here because GitHub's downloads can't be read from a web page. (async: off the window's thread)
#[tauri::command(async)]
fn fetch_version() -> Result<String, String> {
    String::from_utf8(get("version.json")?).map_err(|e| e.to_string())
}

/// Download the new version (`size` bytes, says version.json), put it in this one's place and start it.
#[tauri::command(async)]
fn install_update(app: tauri::AppHandle, size: usize) -> Result<(), String> {
    let bytes = get("Torrekin.exe")?;
    update::check(&bytes, size)?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    update::swap(&exe, &bytes)?;
    std::process::Command::new(&exe)
        .spawn()
        .map_err(|e| format!("it's installed, but didn't start ({e}): close the game and open it again"))?;
    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if let Ok(exe) = std::env::current_exe() {
        update::clean_up(&exe);
    }
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![fetch_version, install_update])
        .run(tauri::generate_context!())
        .expect("error while running Torrekin");
}
