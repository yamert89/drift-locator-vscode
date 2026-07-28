# Changelog

## [1.2.1]

### Fixed

- PostgreSQL connection validation now rejects schemas that do not exist.
- PostgreSQL procedure identity arguments are normalized for stable comparisons.

## [1.2.0]

### Added

- SQLite support for local database file comparison.
- SQLite schema snapshot support for tables, columns, generated columns, indexes, foreign keys, views, and triggers.

### Changed

- Exported schema reports now make source and target easier to distinguish when schema names are the same.

## [1.1.0]

### Added

- MySQL 8.0+ support alongside PostgreSQL.
- Database engine selection in add/edit connection wizards.
- MySQL schema snapshot support for tables, columns, indexes, constraints, views, routines, parameters, triggers, events, partitions, schemas, grants, and users.

## [1.0.0]

Initial release of Drift Locator for VS Code.

### Added

- PostgreSQL schema comparison between two configured database connections.
- Native VS Code side-by-side diff viewer for schema snapshot comparison.
