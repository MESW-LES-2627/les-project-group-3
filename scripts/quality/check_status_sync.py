"""Verify frontend status arrays and labels match backend enums (#111).

Usage:
    python3 scripts/quality/check_status_sync.py

Exits non-zero if any backend AdoptionStatus or ApplicationStatus value is
missing from, or extra in, patas-frontend/src/lib/adoption-status.ts, or lacks
a matching non-empty label.
"""

import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ADOPTION_STATUS_FILE = ROOT / "patas-backend/src/patas_backend/models/adoption/status.py"
ANIMAL_ENUMS_FILE = ROOT / "patas-backend/src/patas_backend/models/animal/enums.py"
FRONTEND_FILE = ROOT / "patas-frontend/src/lib/adoption-status.ts"


def parse_python_enum(file_path: Path, class_name: str) -> set[str]:
    tree = ast.parse(file_path.read_text(encoding="utf-8"), filename=str(file_path))
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name == class_name:
            values: set[str] = set()
            for item in node.body:
                if (
                    isinstance(item, ast.Assign)
                    and isinstance(item.value, ast.Constant)
                    and isinstance(item.value.value, str)
                ):
                    values.add(item.value.value)
            if not values:
                raise ValueError(f"No string enum values found in {class_name} ({file_path})")
            return values
    raise ValueError(f"Could not find class {class_name} in {file_path}")


def parse_const_array(ts_source: str, name: str) -> set[str]:
    pattern = rf"export const {name}\s*=\s*\[(?P<body>.*?)\]\s*as const;"
    match = re.search(pattern, ts_source, flags=re.DOTALL)
    if not match:
        raise ValueError(f"Could not find `export const {name} = [...] as const;`")
    return set(re.findall(r'"([^"]+)"', match.group("body")))


def parse_label_record(ts_source: str, name: str) -> dict[str, str]:
    pattern = rf"export const {name}\s*:\s*Record<[^>]+>\s*=\s*\{{(?P<body>.*?)\}};"
    match = re.search(pattern, ts_source, flags=re.DOTALL)
    if not match:
        raise ValueError(f"Could not find `export const {name}: Record<...> = {{...}};`")
    entries = re.findall(r'^\s*([a-z_]+)\s*:\s*"([^"]*)"', match.group("body"), flags=re.MULTILINE)
    return dict(entries)


def check_pair(
    name: str,
    backend_values: set[str],
    frontend_values: set[str],
    labels: dict[str, str],
) -> list[str]:
    errors: list[str] = []

    missing_in_array = sorted(backend_values - frontend_values)
    extra_in_array = sorted(frontend_values - backend_values)
    if missing_in_array:
        errors.append(f"{name}: missing in frontend array: {missing_in_array}")
    if extra_in_array:
        errors.append(f"{name}: extra in frontend array (not in backend): {extra_in_array}")

    missing_labels = sorted(v for v in backend_values if v not in labels or not labels[v].strip())
    extra_labels = sorted(set(labels) - backend_values)
    if missing_labels:
        errors.append(f"{name}: missing or empty frontend label for: {missing_labels}")
    if extra_labels:
        errors.append(f"{name}: extra frontend labels (not in backend): {extra_labels}")

    return errors


def main() -> int:
    for path in (ADOPTION_STATUS_FILE, ANIMAL_ENUMS_FILE, FRONTEND_FILE):
        if not path.is_file():
            print(f"ERROR: {path} not found")
            return 1

    ts_source = FRONTEND_FILE.read_text(encoding="utf-8")

    errors: list[str] = []
    try:
        animal_statuses = parse_python_enum(ANIMAL_ENUMS_FILE, "AdoptionStatus")
        application_statuses = parse_python_enum(ADOPTION_STATUS_FILE, "ApplicationStatus")
        errors.extend(
            check_pair(
                "AdoptionStatus / ANIMAL_STATUS",
                animal_statuses,
                parse_const_array(ts_source, "ANIMAL_STATUS"),
                parse_label_record(ts_source, "ANIMAL_STATUS_LABEL"),
            )
        )
        errors.extend(
            check_pair(
                "ApplicationStatus / APPLICATION_STATUS",
                application_statuses,
                parse_const_array(ts_source, "APPLICATION_STATUS"),
                parse_label_record(ts_source, "APPLICATION_STATUS_LABEL"),
            )
        )
    except ValueError as err:
        print(f"ERROR: {err}")
        return 1

    if errors:
        print("Status sync check FAILED:")
        for err in errors:
            print(f"  - {err}")
        print(f"\nUpdate {FRONTEND_FILE.relative_to(ROOT)} to match the backend enums.")
        return 1

    print(
        f"Status sync OK: "
        f"{len(animal_statuses)} animal statuses, "
        f"{len(application_statuses)} application statuses."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
