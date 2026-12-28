//! The home dirs, found as `bitplane-sessiond` finds them.

use std::ffi::CStr;
use std::path::PathBuf;

/// Where `.bitplane` is: `$BITPLANE_HOME_DIR` when absolute, else the user's home.
pub fn bitplane_home() -> PathBuf {
    std::env::var_os("BITPLANE_HOME_DIR")
        .map(PathBuf::from)
        .filter(|dir| dir.is_absolute())
        .unwrap_or_else(user_home)
}

/// `$HOME`, else the account database's home.
pub fn user_home() -> PathBuf {
    std::env::var_os("HOME")
        .filter(|home| !home.is_empty())
        .map_or_else(home_from_passwd, PathBuf::from)
}

fn home_from_passwd() -> PathBuf {
    // SAFETY: getpwuid returns null or a pointer into static storage; the home
    // is copied out before anything else can call it.
    let home = unsafe {
        let entry = libc::getpwuid(libc::getuid());
        if entry.is_null() || (*entry).pw_dir.is_null() {
            return PathBuf::from("/");
        }
        CStr::from_ptr((*entry).pw_dir).to_owned()
    };
    PathBuf::from(home.to_string_lossy().into_owned())
}
