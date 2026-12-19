-- ESTATIQ AI Python backend schema. Apply to a fresh PostgreSQL/Supabase database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
	id UUID NOT NULL, 
	email VARCHAR NOT NULL, 
	display_name VARCHAR NOT NULL, 
	avatar_url TEXT, 
	password_hash TEXT NOT NULL, 
	email_verified_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_login_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE TABLE password_resets (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	token_hash TEXT NOT NULL, 
	consumed_at TIMESTAMP WITH TIME ZONE, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	UNIQUE (token_hash)
);
CREATE INDEX ix_password_resets_user_id ON password_resets (user_id);

CREATE TABLE projects (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	name VARCHAR NOT NULL, 
	description TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_projects_user_id ON projects (user_id);

CREATE TABLE sessions (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	token_hash TEXT NOT NULL, 
	user_agent TEXT, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	UNIQUE (token_hash)
);
CREATE INDEX ix_sessions_user_id ON sessions (user_id);

CREATE TABLE sync_log (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	project_id UUID, 
	direction VARCHAR NOT NULL, 
	entity VARCHAR NOT NULL, 
	entity_count INTEGER NOT NULL, 
	status VARCHAR NOT NULL, 
	message TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_sync_log_user_id ON sync_log (user_id);

CREATE TABLE user_settings (
	user_id UUID NOT NULL, 
	theme VARCHAR NOT NULL, 
	preferences JSONB NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE datasets (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	name VARCHAR NOT NULL, 
	split VARCHAR NOT NULL, 
	source VARCHAR NOT NULL, 
	storage_path TEXT, 
	row_count INTEGER NOT NULL, 
	column_count INTEGER NOT NULL, 
	metadata JSONB NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_datasets_project_id ON datasets (project_id);
CREATE INDEX ix_datasets_user_id ON datasets (user_id);

CREATE TABLE diagnostics (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	scope VARCHAR NOT NULL, 
	severity VARCHAR NOT NULL, 
	category VARCHAR NOT NULL, 
	title VARCHAR NOT NULL, 
	description TEXT NOT NULL, 
	evidence JSONB NOT NULL, 
	affected_features JSONB NOT NULL, 
	recommendation TEXT NOT NULL, 
	repairable BOOLEAN NOT NULL, 
	resolved_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_diagnostics_project_id ON diagnostics (project_id);
CREATE INDEX ix_diagnostics_user_id ON diagnostics (user_id);

CREATE TABLE geo_layers (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	name VARCHAR NOT NULL, 
	kind VARCHAR NOT NULL, 
	provenance VARCHAR NOT NULL, 
	geometry JSONB NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_geo_layers_project_id ON geo_layers (project_id);
CREATE INDEX ix_geo_layers_user_id ON geo_layers (user_id);

CREATE TABLE models (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	name VARCHAR NOT NULL, 
	algorithm VARCHAR NOT NULL, 
	metrics JSONB NOT NULL, 
	configuration JSONB NOT NULL, 
	artifact JSONB, 
	artifact_path TEXT, 
	is_active BOOLEAN NOT NULL, 
	version INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_models_project_id ON models (project_id);
CREATE INDEX ix_models_user_id ON models (user_id);

CREATE TABLE repair_history (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	operation VARCHAR NOT NULL, 
	affected_features JSONB NOT NULL, 
	result JSONB NOT NULL, 
	approved_by VARCHAR NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_repair_history_user_id ON repair_history (user_id);
CREATE INDEX ix_repair_history_project_id ON repair_history (project_id);

CREATE TABLE dataset_records (
	id BIGSERIAL NOT NULL, 
	dataset_id UUID NOT NULL, 
	row_index INTEGER NOT NULL, 
	record_id INTEGER, 
	data JSONB NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
);
CREATE INDEX ix_dataset_records_dataset_id ON dataset_records (dataset_id);

CREATE TABLE experiments (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	model_id UUID, 
	name VARCHAR NOT NULL, 
	algorithm VARCHAR NOT NULL, 
	parameters JSONB NOT NULL, 
	features JSONB NOT NULL, 
	metrics JSONB NOT NULL, 
	validation JSONB NOT NULL, 
	diagnostics JSONB NOT NULL, 
	status VARCHAR NOT NULL, 
	duration_ms INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(model_id) REFERENCES models (id) ON DELETE SET NULL
);
CREATE INDEX ix_experiments_user_id ON experiments (user_id);
CREATE INDEX ix_experiments_project_id ON experiments (project_id);

CREATE TABLE predictions (
	id UUID NOT NULL, 
	project_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	model_id UUID, 
	input_features JSONB NOT NULL, 
	predicted_price FLOAT NOT NULL, 
	prediction_interval JSONB NOT NULL, 
	contributions JSONB NOT NULL, 
	"similar" JSONB NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(model_id) REFERENCES models (id) ON DELETE SET NULL
);
CREATE INDEX ix_predictions_project_id ON predictions (project_id);
CREATE INDEX ix_predictions_user_id ON predictions (user_id);
