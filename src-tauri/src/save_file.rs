//! «Guardar como» nativo para la app de escritorio: el WebView guarda en Descargas sin preguntar
//! y el usuario no encuentra el archivo. El frontend entrega el contenido y el usuario elige dónde.

/// Nombre sugerido sin separadores de ruta ni caracteres que Windows no admite.
#[cfg_attr(not(windows), allow(dead_code))]
fn safe_file_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | '?' | '%' | '*' | ':' | '|' | '"' | '<' | '>' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let clean = clean.trim().trim_end_matches('.').to_string();
    if clean.is_empty() {
        "archivo".to_string()
    } else {
        clean
    }
}

/// Devuelve la ruta elegida o `None` si el usuario canceló.
#[cfg(windows)]
fn ask_save_path(owner: isize, file_name: &str) -> Result<Option<std::path::PathBuf>, String> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows_sys::Win32::UI::Controls::Dialogs::{
        CommDlgExtendedError, GetSaveFileNameW, OFN_EXPLORER, OFN_NOCHANGEDIR, OFN_OVERWRITEPROMPT,
        OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };

    let wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };

    let name = safe_file_name(file_name);
    let ext = std::path::Path::new(&name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    // Filtro de dos partes separadas por NUL y terminado en doble NUL.
    let filter = if ext.is_empty() {
        wide("Todos los archivos\0*.*\0")
    } else {
        wide(&format!("{} (*.{ext})\0*.{ext}\0", ext.to_ascii_uppercase()))
    };
    let def_ext = wide(&ext);
    let title = wide("Guardar como");

    let mut buffer = vec![0u16; 32_768];
    for (slot, unit) in buffer.iter_mut().zip(name.encode_utf16().take(250)) {
        *slot = unit;
    }

    let mut ofn: OPENFILENAMEW = unsafe { std::mem::zeroed() };
    ofn.lStructSize = std::mem::size_of::<OPENFILENAMEW>() as u32;
    ofn.hwndOwner = owner as _;
    ofn.lpstrFilter = filter.as_ptr();
    ofn.lpstrFile = buffer.as_mut_ptr();
    ofn.nMaxFile = buffer.len() as u32;
    ofn.lpstrTitle = title.as_ptr();
    if !ext.is_empty() {
        ofn.lpstrDefExt = def_ext.as_ptr();
    }
    ofn.Flags = OFN_EXPLORER | OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;

    // El diálogo del explorador necesita COM en modo apartamento en el hilo que lo abre.
    let com = unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) };
    let ok = unsafe { GetSaveFileNameW(&mut ofn) };
    let err = if ok == 0 { unsafe { CommDlgExtendedError() } } else { 0 };
    if com >= 0 {
        unsafe { CoUninitialize() };
    }

    if ok == 0 {
        return if err == 0 {
            Ok(None)
        } else {
            Err(format!("No se pudo abrir «Guardar como» (código {err})"))
        };
    }
    let len = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    Ok(Some(std::path::PathBuf::from(std::ffi::OsString::from_wide(&buffer[..len]))))
}

/// Pide la carpeta y escribe el archivo. `None` = el usuario canceló.
#[tauri::command]
pub async fn save_file_as(
    window: tauri::Window,
    file_name: String,
    data_base64: String,
) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        use base64::Engine;

        let data = base64::engine::general_purpose::STANDARD
            .decode(data_base64.as_bytes())
            .map_err(|e| format!("Base64 inválido: {e}"))?;
        let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;

        tauri::async_runtime::spawn_blocking(move || {
            let Some(path) = ask_save_path(owner, &file_name)? else {
                return Ok(None);
            };
            std::fs::write(&path, &data).map_err(|e| format!("No se pudo guardar el archivo: {e}"))?;
            Ok(Some(path.to_string_lossy().into_owned()))
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (window, file_name, data_base64);
        Err("«Guardar como» solo está disponible en Windows".to_string())
    }
}
