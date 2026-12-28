#!/usr/bin/env python3
from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
THEME = ROOT / "theme"
ECHELON = REPO / "Echelon"
CHROME = Path("Profile Folder", "chrome")
OUTPUT_DIR = ROOT / "dist"

DEV_SUFFIXES = {".scss", ".map"}
DEV_FILES = {"package.json"}
ARCHIVE_TIMESTAMP = (1980, 1, 1, 0, 0, 0)


def git(*args):
    return subprocess.run(
        ["git", *args], cwd=REPO, check=True, capture_output=True, encoding="utf-8"
    ).stdout


def copy_echelon(target):
    for name in git("ls-files", "-z", "--", str(ECHELON)).split("\0"):
        if name:
            copy = target / (REPO / name).relative_to(ECHELON)
            copy.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / name, copy)


def compile_scss(chrome, tools):
    tools.mkdir()
    shutil.copy(chrome / "package.json", tools)
    subprocess.run([shutil.which("npm"), "install", "--no-audit", "--no-fund"], cwd=tools, check=True)
    sass = shutil.which("sass", path=tools / "node_modules" / ".bin")
    subprocess.run([sass, "--quiet", ".:."], cwd=chrome, check=True)


def read_files(folder):
    return {
        path.relative_to(folder).as_posix(): path.read_bytes()
        for path in folder.rglob("*") if path.is_file()
    }


def write_archive(output, files):
    with zipfile.ZipFile(output, "w") as archive:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(name, ARCHIVE_TIMESTAMP)
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, zipfile.ZIP_DEFLATED, 9)
    print(output)


def build():
    with tempfile.TemporaryDirectory() as temp:
        echelon = Path(temp, "Echelon")
        chrome = echelon / CHROME
        copy_echelon(echelon)
        compile_scss(chrome, Path(temp, "tools"))

        version_file = chrome / "version.json"
        version_info = json.loads(version_file.read_text(encoding="utf-8"))
        date = datetime.now(timezone.utc).strftime("%y%m%d")
        version_info["build"] = f"{git('rev-list', '--count', 'HEAD').strip()}-{date}"
        version_info["hash"] = git("rev-parse", "--short", "HEAD").strip()
        version = f"{version_info['version']}.{version_info['build']}"
        version_file.write_text(json.dumps(version_info, indent="\t"), encoding="utf-8")

        zip_files = read_files(echelon)
        chrome_files = read_files(chrome)

    xpi_files = {
        "LICENSE": (REPO / "LICENSE").read_bytes(),
        "preview.png": (REPO / "images" / "preview.png").read_bytes(),
        **read_files(THEME),
    }
    for name, data in chrome_files.items():
        path = Path(name)
        if path.suffix not in DEV_SUFFIXES and path.name not in DEV_FILES:
            xpi_files["chrome/" + name] = data
    xpi_files["install.rdf"] = xpi_files["install.rdf"].replace(b"@VERSION@", version.encode())

    OUTPUT_DIR.mkdir(exist_ok=True)
    write_archive(OUTPUT_DIR / f"echelon-{version}.zip", zip_files)
    write_archive(OUTPUT_DIR / f"echelon-{version}.xpi", xpi_files)


if __name__ == "__main__":
    build()
