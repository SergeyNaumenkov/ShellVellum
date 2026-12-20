use std::{
    io::{self, Write},
    path::Path,
};

// Write to a temporary file on the same volume before replacing the original.
pub fn write_atomic(path: &Path, content: &str) -> io::Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap_or(Path::new(".")))?;
    tmp.write_all(content.as_bytes())?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}
