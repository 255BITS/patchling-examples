use patchling::{apply_anchored, Files};
use std::{error::Error, fs, path::Path};

fn main() -> Result<(), Box<dyn Error>> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let read = |name: &str| fs::read_to_string(root.join(name));
    let mut files = Files::new();
    for path in ["docs/usage.md", "settings.toml"] {
        files.insert(path.into(), read(&format!("project/{path}"))?);
    }

    // Files is a BTreeMap, so the paths are already sorted.
    for (path, text) in apply_anchored(&read("change.patch")?, &files)? {
        print!("== {path}\n{text}");
    }

    match apply_anchored(&read("stale.patch")?, &files) {
        Err(error) => println!(
            "== stale.patch\nrefused: {} {}",
            error.code(),
            error.path().unwrap_or_default()
        ),
        Ok(_) => return Err("The stale patch was applied".into()),
    }
    Ok(())
}
