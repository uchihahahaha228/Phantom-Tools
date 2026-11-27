use serde::{Serialize, Serializer};

/// Errors returned to the frontend as plain strings.
/// Codes such as `not_found` or `hotkey_conflict:<label>` are translated in the UI.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("io:{0}")]
    Io(#[from] std::io::Error),
    #[error("json:{0}")]
    Json(#[from] serde_json::Error),
    #[error("tauri:{0}")]
    Tauri(#[from] tauri::Error),
    #[error("not_found")]
    NotFound,
    #[error("{0}")]
    Code(String),
}

impl AppError {
    pub fn code(code: impl Into<String>) -> Self {
        AppError::Code(code.into())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
