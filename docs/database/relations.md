# Database map

Selected columns. A table can appear in more than one diagram. See the [complete ER model](../../er_diagram.md) for all columns.

## 1. Workspace permissions

```mermaid
erDiagram
    users {
        bigint id PK
        text username UK
        timestamptz created_at
    }
    workspaces {
        bigint id PK
        text name
        bigint created_by FK
        bigint owner_id FK
        timestamptz created_at
    }
    memberships {
        bigint workspace_id PK, FK
        bigint user_id PK, FK
        smallint role_id PK, FK
    }
    roles {
        smallint id PK
        text name UK
    }
    workspace_files {
        bigint id PK
        bigint workspace_id FK
        bigint uploaded_by FK
        timestamptz created_at
    }
    users |o--o{ workspaces : "owns / created"
    workspaces ||--o{ memberships : "has"
    users ||--o{ memberships : "is member"
    roles ||--o{ memberships : "grants"
    workspaces ||--o{ workspace_files : "stores"
    users |o--o{ workspace_files : "uploads"
```

## 2. Identity and authentication

```mermaid
erDiagram
    users {
        bigint id PK
        text username UK
        timestamptz created_at
    }
    password_credentials {
        bigint user_id PK, FK
    }
    user_identities {
        bigint id PK
        bigint user_id FK
        smallint provider_id FK
        timestamptz created_at
    }
    auth_providers {
        smallint id PK
        text name UK
    }
    admins {
        bigint user_id PK, FK
    }
    sessions {
        bigint id PK
        bigint user_id FK
        timestamptz created_at
    }
    users ||--o| password_credentials : "logs in with"
    users ||--o{ user_identities : "logs in with"
    auth_providers ||--o{ user_identities : "provides"
    users ||--o| admins : "is"
    users ||--o{ sessions : "has"
```

## 3. Model catalog and pipeline versions

```mermaid
erDiagram
    model_providers {
        smallint id PK
        text name UK
    }
    models {
        bigint id PK
        smallint provider_id FK
        text name
        timestamptz created_at
    }
    model_capabilities {
        bigint model_id PK, FK
        smallint capability_id PK, FK
    }
    capabilities {
        smallint id PK
        text name UK
    }
    pipelines {
        smallint id PK
        text name UK
    }
    pipeline_versions {
        bigint id PK
        smallint pipeline_id FK
        integer version_code
        timestamptz created_at
    }
    tasks {
        bigint id PK
        bigint workspace_id FK
        bigint pipeline_version_id FK
        bigint model_id FK
        text title
        task_status status
        bigint created_by FK
        bigint reviewer_id FK
        timestamptz created_at
    }
    model_providers ||--o{ models : "serves"
    models ||--o{ model_capabilities : "has"
    capabilities ||--o{ model_capabilities : "describes"
    pipelines ||--o{ pipeline_versions : "has versions"
    pipeline_versions ||--o{ tasks : "runs"
    models ||--o{ tasks : "used by"
```

## 4. Evidence and publication

```mermaid
erDiagram
    direction LR
    tasks {
        bigint id PK
        bigint workspace_id FK
        bigint pipeline_version_id FK
        bigint model_id FK
        text title
        task_status status
        bigint created_by FK
        bigint reviewer_id FK
        timestamptz created_at
    }
    works {
        bigint task_id PK, FK
        timestamptz created_at
    }
    work_revisions {
        bigint task_id PK, FK
        integer revision PK
        text file_path
    }
    work_sources {
        integer revision FK
        bigint id PK
        bigint work_id FK
        text title
        text location
    }
    quotes {
        bigint id PK
        bigint work_source_id FK
        text claim
        text quote
        timestamptz created_at
    }
    task_reviews {
        integer revision FK
        bigint id PK
        bigint task_id FK
        bigint reviewer_id FK
        review_result result
        timestamptz created_at
    }
    publishers {
        bigint id PK
        text name UK
        bigint owner_id FK
        timestamptz created_at
    }
    publications {
        bigint id PK
        bigint publisher_id FK
        text title
    }
    tasks ||--o| works : "produces"
    works ||--o{ work_revisions : "retains"
    work_revisions ||--o{ work_sources : "uses"
    work_revisions |o--o| task_reviews : "decided by"
    work_sources ||--o{ quotes : "backs"
    tasks ||--o{ task_reviews : "is reviewed"
    publishers ||--o{ publications : "signs"
    works ||--o| publications : "is published as"
```

## 5. Execution and model calls

```mermaid
erDiagram
    direction LR
    tasks {
        bigint id PK
        bigint workspace_id FK
        bigint pipeline_version_id FK
        bigint model_id FK
        text title
        task_status status
        bigint created_by FK
        bigint reviewer_id FK
        timestamptz created_at
    }
    task_steps {
        bigint task_id PK, FK
        smallint step_index PK
        task_step_status status
        bigint review_id FK
    }
    task_reviews {
        integer revision FK
        bigint id PK
        bigint task_id FK
        bigint reviewer_id FK
        review_result result
        timestamptz created_at
    }
    llm_calls {
        bigint id PK
        bigint task_id FK
        smallint step_index FK
        bigint model_id FK
        llm_call_status status
        timestamptz created_at
    }
    llm_responses {
        bigint call_id PK, FK
        integer output_tokens
        timestamptz created_at
    }
    models {
        bigint id PK
        smallint provider_id FK
        text name
        timestamptz created_at
    }
    models ||--o{ tasks : "used by"
    tasks ||--o{ task_steps : "has"
    task_reviews |o--o{ task_steps : "causes revise"
    task_steps ||--o{ llm_calls : "makes"
    models ||--o{ llm_calls : "answers"
    llm_calls ||--o| llm_responses : "gets"
    tasks ||--o{ task_reviews : "is reviewed"
```

## 6. Independent records

```mermaid
erDiagram
    activity_events {
        bigint id PK
        text action
        bigint target_id
    }
    log_deletions {
        bigint call_id PK
        timestamptz created_at
    }
```

Audit events and log cleanup requests must survive deletion of their original records. They intentionally have no foreign keys.

## 7. Personal, community and workspace resources

```mermaid
erDiagram
    direction LR
    users {
        bigint id PK
    }
    library_items {
        bigint id PK
        bigint owner_id FK
        text name
        integer version
    }
    community_packages {
        bigint id PK
        bigint author_id FK
        text kind
        text name
        text title
        text description
    }
    community_releases {
        bigint id PK
        bigint package_id FK
        integer version
        text content
        timestamptz published_at
    }
    package_stars {
        bigint package_id PK, FK
        bigint user_id PK, FK
        timestamptz created_at
    }
    workspaces {
        bigint id PK
    }
    tasks {
        bigint id PK
        bigint workspace_id FK
    }
    workspace_resources {
        bigint id PK
        bigint workspace_id FK
        text kind
    }
    task_resources {
        bigint workspace_id FK
        bigint task_id PK, FK
        bigint resource_id PK, FK
    }
    users ||--o{ library_items : "owns"
    users ||--o{ community_packages : "publishes"
    community_packages ||--o{ community_releases : "versions"
    community_packages ||--o{ package_stars : "receives"
    users ||--o{ package_stars : "stars"
    workspaces ||--o{ tasks : "holds"
    workspaces ||--o{ workspace_resources : "provides"
    tasks ||--o{ task_resources : "selects"
    workspace_resources ||--o{ task_resources : "attached"
```
