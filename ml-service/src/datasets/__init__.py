"""Automated external-dataset pipeline: discover → download → extract → normalise → map → validate → report.

Entry point: python -m src.datasets.cli --help. Sources live in config/external_sources.json.
Rules: raw files are never modified or overwritten (a changed file gets a new version folder);
missing values stay missing; units are converted only when the unit is known; every row keeps
its source, year, unit and boundary.
"""
