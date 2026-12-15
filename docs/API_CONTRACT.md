# LearnGuard — API Contract Frontend ↔ Backend

> **Phiên bản:** 1.2 (2026-12-04)
> **Nguồn chân lý:** backend OpenAPI tự sinh tại `GET /docs` (FastAPI) + `backend/docs/DB_CONTRACT.md` v1.0 rev2.
> **Nguyên tắc:** frontend chỉ gọi REST API; không đụng DB, model registry, LLM.

---

## 1. Endpoint hiện có của backend

### 1.1 `GET /health` → ops

```json
{
  "status": "ok",
  "app": "LearnGuard Backend",
  "version": "0.1.0",
  "dependencies": { "database": "reachable", "llm": "not_configured" }
}
```

`database` ∈ `reachable` | `unreachable` | `not_configured`.

### Authentication

`POST /auth/login` accepts `{ "email": string, "password": string }` and returns `access_token`, `token_type`, `expires_in` (seconds), `role` and `display_name`. The client stores the token and calculated expiry in sessionStorage, rejects expired sessions, and sends the token as `Authorization: Bearer <token>` on authenticated calls. On startup, `GET /auth/me` returns `user_id`, `email`, `role` and `display_name`; its role replaces the stored role before protected routes render. Logout clears the session. Authenticated 401 responses clear the session and redirect to login; login failures, 403 and 429 are displayed as errors.

UI role gating is for navigation only. The backend must enforce authentication and authorization on every protected endpoint. `VITE_USE_MOCK` and `VITE_USE_MOCK_AUTH` default to false and are enabled only by the exact string `true`. Real data requests never fall back to mock data. Mock authentication is independently opt-in and may be used when the backend is unreachable.

### 1.2 `GET /predictions` — danh sách ưu tiên advisor

Query params:

| Param               | Kiểu                                                                  | Ghi chú                          |
| ------------------- | --------------------------------------------------------------------- | -------------------------------- |
| `status`            | `scored` \| `insufficient_data` \| `manual_review` \| `no_prediction` | tuỳ chọn                         |
| `code_module`       | str ≤ 8                                                               | tuỳ chọn                         |
| `code_presentation` | str ≤ 8                                                               | tuỳ chọn                         |
| `order_by`          | `risk_score` (mặc định) \| `uncertainty` \| `scored_at`               | `order` được chấp nhận như alias |
| `limit`             | 1–500, mặc định 50                                                    |                                  |
| `offset`            | ≥ 0                                                                   |                                  |

Response — **có `total` thật** (không cần heuristic "15+"):

```json
{
  "items": [ { …PredictionOut } ],
  "total": 5314,
  "limit": 50,
  "offset": 0
}
```

Sắp xếp: `ORDER BY {order_by} DESC NULLS LAST` — dòng thiếu score không chèn đầu.

### 1.3 `GET /predictions/{code_module}/{code_presentation}/{student_key}`

PK composite — 404 nếu không tồn tại. Đây là chi tiết 1 dự đoán.

### 1.4 `GET /predictions/by-student/{student_key}`

Toàn bộ dự đoán của 1 sinh viên (có thể nhiều học phần), sort `scored_at` DESC.

### 1.5 Shape `PredictionOut` (mapping snake_case ↔ camelCase)

| Backend             | Frontend           | Kiểu / Ghi chú                                                                           |
| ------------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| `code_module`       | `codeModule`       | string                                                                                   |
| `code_presentation` | `codePresentation` | string                                                                                   |
| `student_key`       | `studentKey`       | string 16 hex — **pseudonymous, không phải tên/mã SV thật**                              |
| `split`             | `split`            | `train` \| `validation` \| `holdout`                                                     |
| `risk_score`        | `riskScore`        | number \| null                                                                           |
| `predicted_label`   | `predictedLabel`   | 0 \| 1 \| null                                                                           |
| `threshold`         | `threshold`        | number \| null                                                                           |
| `uncertainty`       | `uncertainty`      | number \| null                                                                           |
| `status`            | `status`           | 4 giá trị như trên                                                                       |
| `review_reason`     | `reviewReason`     | `insufficient_data` \| `high_uncertainty` \| `no_prediction` \| null                     |
| `model_version`     | `modelVersion`     | string                                                                                   |
| `snapshot_version`  | `snapshotVersion`  | string                                                                                   |
| `cutoff_day`        | `cutoffDay`        | number                                                                                   |
| `top_signals`       | `topSignals`       | **backend trả array đã parse** → `Signal[]` (client nhận thêm JSON string cho phòng thủ) |
| `run_id`            | `runId`            | string                                                                                   |
| `scored_at`         | `scoredAt`         | ISO-8601 string \| null                                                                  |

`Signal = { featureName: string; contribution: number; direction: 'increases_risk' | 'decreases_risk' }` — parse phòng thủ: JSON hỏng/unknown → `[]`, không crash.

### 1.6 Error contract

Backend trả lỗi mặc định FastAPI: `{ "detail": <string> }` với HTTP status chuẩn (400 tham số sai, 404 không tìm thấy, 422 validation, 503 chưa cấu hình DB). Frontend chuẩn hóa về:

```ts
interface ApiError {
  code: string;
  message: string;
  requestId?: string;
}
// code: HTTP_<status> | NETWORK_ERROR | UNKNOWN_ERROR
```

---

## 1.7 `POST /briefs/generate` — tạo/regenerate brief tư vấn (M8) ✅

JSON body (PK composite của ml_predictions):

```json
{ "code_module": "DDD", "code_presentation": "2014B", "student_key": "abc…" }
```

Response 200 — `BriefOut`:

```json
{
  "brief_id": 1,
  "code_module": "DDD",
  "code_presentation": "2014B",
  "student_key": "abc…",
  "version": 1,
  "status": "generated",
  "summary": "…",
  "reasons": [{ "text": "…", "evidence_features": ["feature_name"] }],
  "support_suggestions": ["…"],
  "limitations": ["…"],
  "model_name": "gemini/gemini-3.1-flash-lite",
  "latency_ms": 1234,
  "created_at": "2026-11-06T…"
}
```

- `status` ∈ `generated` \| `fallback_review` \| `unavailable` — **backend KHÔNG bao giờ trả 500 vì lỗi LLM**: LLM lỗi → 200 với `fallback_review` (brief dự phòng theo mẫu) hoặc `unavailable` (không có nội dung).
- Regenerate cùng 1 dự đoán → backend tự `version + 1`.
- Lỗi: 404 `{"detail": "prediction_not_found"}` (không có dự đoán), 503 DB.

## 1.8 `GET /briefs/{brief_id}` ✅

Cùng shape `BriefOut` như §1.7. 404 nếu không tồn tại.

## 1.9 `POST /briefs/{brief_id}/decision` — ghi nhận quyết định cố vấn ✅

Body: `{"decision": "accepted"}` hoặc `{"decision": "rejected"}` (400 nếu giá trị khác).

Response 200:

```json
{ "brief_id": 1, "decision": "accepted", "decided_at": "2026-11-06T…" }
```

Mapping snake_case ↔ camelCase (brief):

| Backend                                             | Frontend                                         | Ghi chú                                                  |
| --------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| `brief_id`                                          | `briefId`                                        | number                                                   |
| `code_module` / `code_presentation` / `student_key` | `codeModule` / `codePresentation` / `studentKey` | PK composite của dự đoán liên quan                       |
| `version`                                           | `version`                                        | tăng mỗi lần regenerate                                  |
| `status`                                            | `status`                                         | 3 giá trị §1.7 (+ `accepted`/`rejected` chỉ ở mock demo) |
| `reasons[].evidence_features`                       | `reasons[].evidenceFeatures`                     | string[]                                                 |
| `support_suggestions` / `limitations`               | `supportSuggestions` / `limitations`             | string[]                                                 |
| `model_name`                                        | `modelName`                                      | tuỳ chọn                                                 |
| `latency_ms`                                        | `latencyMs`                                      | tuỳ chọn                                                 |
| `created_at`                                        | `createdAt`                                      | ISO-8601                                                 |
| `edited_at` (§1.10)                                 | `editedAt`                                       | ISO-8601 \| null — thời điểm sửa nội dung lần cuối       |
| `decided_at` (decision)                             | `decidedAt` (`BriefDecision`)                    | ISO-8601                                                 |

Frontend parse phòng thủ giống §1.5: reasons/suggestions/limitations hỏng shape → rỗng, không crash. `fallback_review`/`unavailable` hiển thị nhãn riêng "Brief dự phòng — LLM không khả dụng", không giả vờ là brief do LLM sinh.

## 1.10 `PUT /briefs/{brief_id}` — chỉnh sửa nội dung brief (M8) ✅

JSON body — **tất cả trường optional nhưng phải có ít nhất 1 trường**:

```json
{
  "summary": "…",
  "reasons": [{ "text": "…", "evidence_features": ["feature_name"] }],
  "support_suggestions": ["…"],
  "limitations": ["…"]
}
```

Response 200 — cùng shape `BriefOut` như §1.7, kèm thêm trường `edited_at`:

| Backend     | Frontend   | Ghi chú                                                |
| ----------- | ---------- | ------------------------------------------------------ |
| `edited_at` | `editedAt` | ISO-8601 \| null — `null` nếu brief chưa từng được sửa |

Ý nghĩa:

- Edit **KHÔNG đổi** `version` (version chỉ tăng khi regenerate LLM), **KHÔNG đổi** `status`/decision.
- Regenerate (LLM mới) reset `edited_at` về `null`.
- `GET /briefs/{brief_id}` cũng trả `edited_at`.

Lỗi: 400 body sai/rỗng (`{"detail": …}`), 404 brief không tồn tại. Frontend parse `edited_at` phòng thủ như các trường khác (thiếu → `null`, không crash).

## 1.11 `GET /evaluations` + `GET /evaluations/{run_id}` — scorecard đánh giá tự động (3 gates: data / ml / llm) ✅

Trang frontend "Đánh giá tự động" (`/evaluations`) đọc 2 endpoint này. Backend trả **snake_case**, frontend map sang camelCase như §1.5.

### `GET /evaluations?limit=20` → 200

```json
{
  "runs": [
    {
      "run_id": "eval-report-20261106",
      "created_at": "2026-11-06T09:30:00+07:00",
      "subjects": ["data", "ml"],
      "combined_summary": { "total": 13, "pass": 12, "warn": 1, "fail": 0, "skipped": 0 },
      "overall_status": "pass",
      "reports_available": ["eval_data.json", "eval_ml.json"]
    }
  ],
  "total": 9,
  "limit": 20
}
```

- `overall_status` ∈ `pass` | `warn` | `fail` | `skipped` — badge PASS xanh / WARN vàng / FAIL đỏ / SKIPPED xám.
- `subjects` = các gate đã chạy trong lần đánh giá (`data` / `ml` / `llm`).

### `GET /evaluations/{run_id}` → 200

```json
{
  "run_id": "eval-report-20261106",
  "created_at": "2026-11-06T09:30:00+07:00",
  "reports": {
    "data": { …Scorecard },
    "ml":   { …Scorecard }
  }
}
```

Shape `Scorecard` (mỗi subject 1 scorecard):

```json
{
  "schema_version": "learnguard.eval.v1",
  "run_id": "eval-report-20261106",
  "subject": "data",
  "created_at": "2026-11-06T09:30:00+07:00",
  "inputs": "snapshot-v1:cutoff27 · 6.510 dòng",
  "checks": [
    {
      "id": "data_missing_values",
      "name": "Tỷ lệ giá trị thiếu",
      "status": "pass",
      "threshold": "<= 5%",
      "observed": "1.8%",
      "details": "Mô tả tiếng Việt cho cố vấn…"
    }
  ],
  "summary": { "total": 13, "pass": 12, "warn": 1, "fail": 0, "skipped": 0 }
}
```

- `checks[].status` ∈ `pass` | `warn` | `fail` | `skipped` — **status lạ → frontend treat như `skipped`** (badge xám), không crash.
- `threshold` / `observed` có thể là scalar hoặc object — frontend format gọn thành chuỗi (`object` → `key: value · key: value`); `observed` dài hiển thị dạng expandable (`<details>`).
- Lỗi: 404 `evaluation_not_found`, 503 `evaluations_dir_not_configured` (→ `HTTP_404` / `HTTP_503` chuẩn §1.6).

Mapping snake_case ↔ camelCase (evaluations):

| Backend                                                                  | Frontend                         | Ghi chú                                                 |
| ------------------------------------------------------------------------ | -------------------------------- | ------------------------------------------------------- |
| `runs[].run_id`                                                          | `runId`                          | string                                                  |
| `runs[].created_at`                                                      | `createdAt`                      | ISO-8601, hiển thị vi-VN                                |
| `runs[].subjects`                                                        | `subjects`                       | string[]                                                |
| `runs[].combined_summary`                                                | `combinedSummary`                | `{ total, pass, warn, fail, skipped }`                  |
| `runs[].overall_status`                                                  | `overallStatus`                  | 4 giá trị như trên                                      |
| `runs[].reports_available`                                               | `reportsAvailable`               | string[] tên file report                                |
| `reports`                                                                | `reports: EvaluationScorecard[]` | object → mảng, sort data → ml → llm                     |
| `checks[].id` / `name` / `status` / `threshold` / `observed` / `details` | cùng tên                         | `threshold`/`observed`/`inputs` được format thành chuỗi |

---

## 1.12 `GET /audit-logs` — nhật ký hệ thống

Trang frontend "Nhật ký hệ thống" (`/audit`, **chỉ Quản trị**) đọc endpoint này. Backend trả **snake_case**, frontend map sang camelCase như §1.5.

### `GET /audit-logs?limit=50&action=&entity=` → 200

```json
{
  "logs": [
    {
      "log_id": "log-0002",
      "at": "2026-11-06T09:38:44+07:00",
      "user_id": "u-advisor-01",
      "actor_email": "advisor@learnguard.vn",
      "actor_name": "Nguyễn Văn Cố Vấn",
      "action": "brief_generate",
      "entity": "briefs",
      "entity_id": "5001",
      "payload": { "code_module": "AAA", "student_key": "7bd60ace00000001" }
    }
  ],
  "total": 14,
  "limit": 50,
  "actions": [
    "brief_edit",
    "brief_generate",
    "decision_accept",
    "decision_reject",
    "evaluation_read",
    "evaluation_run",
    "login_failed",
    "login_success",
    "prediction_list"
  ],
  "entities": ["auth", "briefs", "evaluations", "predictions"]
}
```

- Query params (tất cả optional): `limit` (mặc định 50), `action`, `entity` — filter chính xác theo giá trị.
- `logs` sort **mới nhất trước** theo `at`.
- `actions` / `entities` = danh sách giá trị duy nhất để frontend render bộ lọc "Hành động" / "Đối tượng".
- `actor_*` = `null` → hệ thống tự động (scheduler/pipeline) — frontend hiển thị "Hệ thống".
- `payload` = object tùy hành động hoặc `null` — frontend hiển thị dạng `<details>` JSON pretty, payload hỏng không crash UI.
- UI map `action` → nhãn tiếng Việt + màu badge: `brief_*`/`decision_*` indigo · `evaluation_*` success · `login_success` warn · `login_failed` đỏ · còn lại neutral. Action lạ → giữ string gốc, badge neutral.
- Lỗi: 503 `database_not_configured` (→ `HTTP_503` chuẩn §1.6) — frontend hiển thị error state + nút Thử lại.

Mapping snake_case ↔ camelCase (audit-logs):

| Backend                                         | Frontend                              | Ghi chú                                        |
| ----------------------------------------------- | ------------------------------------- | ---------------------------------------------- |
| `logs[].log_id`                                 | `logId`                               | string, key cho React                          |
| `logs[].at`                                     | `at`                                  | ISO-8601, hiển thị vi-VN full                  |
| `logs[].user_id` / `actor_email` / `actor_name` | `userId` / `actorEmail` / `actorName` | null → "Hệ thống"                              |
| `logs[].action`                                 | `action`                              | nhãn VN qua `ACTION_LABEL`                     |
| `logs[].entity` / `entity_id`                   | `entity` / `entityId`                 | hiển thị `entity #entity_id`                   |
| `logs[].payload`                                | `payload`                             | object \| null (JSON string hợp lệ được parse) |
| `total` / `limit` / `actions` / `entities`      | cùng tên                              | bộ đếm + option cho bộ lọc                     |

---

## 1.13 `GET /predictions/{code_module}/{code_presentation}/{student_key}/activity` — hành vi 4 tuần trước ngày cắt

Trang Hồ sơ sinh viên (`StudentDetailPage`) đọc endpoint này cho card "Hành vi 4 tuần trước ngày cắt": bar chart clicks theo tuần + timeline bài nộp. Backend trả **snake_case**, frontend map sang camelCase như §1.5. Card fetch song song với hồ sơ; lỗi KHÔNG làm chết trang.

### `GET /predictions/{m}/{p}/{s}/activity` → 200

```json
{
  "cutoff_day": 27,
  "weeks": [
    { "label": "Trước khóa", "from_day": -14, "to_day": -1, "clicks": 45, "days_active": 3 },
    { "label": "Tuần 1", "from_day": 0, "to_day": 6, "clicks": 210, "days_active": 6 },
    { "label": "Tuần 2", "from_day": 7, "to_day": 13, "clicks": 185, "days_active": 5 },
    { "label": "Tuần 3", "from_day": 14, "to_day": 20, "clicks": 42, "days_active": 3 },
    { "label": "Tuần 4", "from_day": 21, "to_day": 27, "clicks": 18, "days_active": 2 }
  ],
  "submissions": [
    { "assessment_type": "TMA", "assessment_day": 12, "submitted_day": 18, "score": 78, "weight": 10, "status": "submitted" },
    { "assessment_type": "CMA", "assessment_day": 24, "submitted_day": null, "score": null, "weight": 15, "status": "not_submitted" }
  ],
  "activity_breakdown": [
    { "category": "forum", "clicks": 120 },
    { "category": "resources", "clicks": 96 },
    { "category": "quiz", "clicks": 58 },
    { "category": "homepage", "clicks": 40 }
  ]
}
```

- `weeks` = 5 khoảng thời gian: trước khóa (ngày -14 đến -1) và tuần 1–4 (ngày 0 đến 27). Giao diện chuyển đổi giữa đường hoạt động theo ngày và theo tuần.
- `submissions` đánh dấu hạn nộp trên biểu đồ và hiển thị danh sách bài đã nộp/chưa nộp, điểm và ngày nộp. `score` / `submitted_day` có thể là `null` khi chưa có dữ liệu.
- `daily` = danh sách `{day, clicks}` từ ngày -14 đến hết ngày 27; cộng gộp các lượt trong ngày, điền 0 cho ngày không có hoạt động và không chứa ngày sau mốc quan sát. Frontend dùng để vẽ đường theo ngày và xác định lần hoạt động cuối; backend cũ không có trường này vẫn xem được biểu đồ theo tuần.
- `activity_breakdown` = tổng lượt tương tác theo loại tài nguyên, được giữ trong API cho các màn hình cần chi tiết.
- Mapping snake_case ↔ camelCase: `cutoff_day`→`cutoffDay`, `daily[]`→`daily[]`, `weeks[]`→`weeks[]` (`from_day`/`to_day`/`days_active`→`fromDay`/`toDay`/`daysActive`), `submissions[]`→`submissions[]` (`assessment_type`/`assessment_day`/`submitted_day`/`weight`→`assessmentType`/`assessmentDay`/`submittedDay`/`weight`), `activity_breakdown[]`→`activityBreakdown[]`.
- Lỗi: 404 `student_not_found` (→ `HTTP_404` chuẩn §1.6) — frontend **ẩn card hoàn toàn**; 503 `oulad_data_not_configured` (→ `HTTP_503`) — frontend hiển thị dòng nhỏ "Không tải được dữ liệu hành vi", các card khác hoạt động bình thường.
- Payload hỏng (weeks/submissions/breakdown không phải array, trường thiếu) → frontend fallback về giá trị an toàn (mảng rỗng / 0 / null), không crash UI.

---

## 1.14 Cập nhật dự đoán ML

Tất cả endpoint cần đăng nhập với vai cố vấn hoặc quản trị. Dùng cùng khóa
`{code_module}/{code_presentation}/{student_key}` của hồ sơ. Không gửi đặc
trưng, điểm dự đoán, đường dẫn mô hình hoặc ngưỡng do người dùng nhập.

| Endpoint                                                     | Hành vi                                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `POST /predictions/{m}/{p}/{s}/rescore`                      | Chạy ML trên dữ liệu ngày 27 đã cấu hình; lưu bản xem trước, chưa sửa dự đoán hiện tại. Không cần body. |
| `POST /predictions/{m}/{p}/{s}/rescore/{request_id}/confirm` | Chỉ người tạo xác nhận; kiểm bản cũ và artifact, ghi trong giao dịch. Không cần body.                   |
| `GET /predictions/{m}/{p}/{s}/rescores`                      | Trả mảng tối đa 20 lượt đã xác nhận, mới nhất trước.                                                    |

Response xem trước/xác nhận:

| Backend                      | Frontend                   | Nội dung                                                   |
| ---------------------------- | -------------------------- | ---------------------------------------------------------- |
| `request_id`                 | `requestId`                | UUID, giữ nguyên khi xác nhận hoặc thử lại                 |
| `state`                      | `state`                    | `preview` hoặc `confirmed`                                 |
| `actor_id`                   | `actorId`                  | Người tạo và xác nhận                                      |
| `created_at`, `confirmed_at` | `createdAt`, `confirmedAt` | Thời gian ISO; thời gian xác nhận có thể null              |
| `before`, `after`            | `before`, `after`          | Bản ghi trước/sau, client ánh xạ thành `StudentPrediction` |

`before`/`after` lưu dạng record nội bộ: `top_signals_json` và `features_json`
là chuỗi JSON, khác với `top_signals`/`features` đã parse ở `PredictionOut`.
Client `rescorePrediction()` parse hai trường này. Các trường định danh, điểm,
nhãn, ngưỡng, trạng thái, phiên bản, `run_id` và `scored_at` được giữ đầy đủ.
Bản xem trước hết hạn sau 15 phút; xác nhận lặp cùng UUID trả lại lượt đã lưu
và không ghi đè dự đoán mới hơn. Client tải lại `getPrediction()` sau xác nhận.

- 403 `rescore_owner_required`: xác nhận của người khác bị từ chối.
- 404: không có hồ sơ/request hoặc request không thuộc hồ sơ.
- 409: `prediction_changed_refresh_preview`, `rescore_preview_expired`,
  `rescore_artifacts_changed` hoặc `rescore_requires_day_27_and_threshold`.
- 429 `rescore_rate_limit`: đã có 5 lượt xem trước trong phút gần nhất.
- 503: `rescore_not_configured`, `rescore_artifacts_unavailable`, `rescore_inference_failed`.
- 504 `rescore_timeout`: tiến trình ML quá hạn 60 giây.

Client dành tối thiểu 240 giây cho POST xem trước, không tự gọi lại; timeout
đọc dữ liệu giữ nguyên. Giao diện cho bỏ bản xem trước, báo điểm không đổi,
ẩn điểm khi thiếu dữ liệu và phân biệt rõ mock với ML thật.

### Tóm tắt cũ sau cập nhật ML

`BriefOut` thêm `prediction_stale` (boolean, client `predictionStale`). Khi
xác nhận dự đoán mới, các tóm tắt hiện có được đánh dấu cũ và phiên chat đang
hoạt động được chuyển `archived`. `prediction_run_id` nằm trong nội dung lưu
để kiểm tra nguồn dự đoán của tóm tắt mới. Tóm tắt cũ vẫn xem được, UI khóa nút
duyệt; API quyết định trả 409 `brief_prediction_stale_regenerate_required`.
Tạo lại tóm tắt là thao tác riêng, không tự gọi LLM khi cập nhật ML.

Cấu hình/migration: xem `backend/docs/PREDICTION_REFRESH.md` trong repo backend.
Mock trả `demo: true`, giữ nguyên điểm, lưu lịch sử trong bộ nhớ; reload trang
sẽ mất lịch sử mock. Chế độ thật lưu lịch sử trong PostgreSQL.

---

## 1.15 `GET /predictions/{code_module}/{code_presentation}/class-statistics`

Cần Bearer token của cố vấn hoặc quản trị viên. Query `cutoff_day` là ngày quan sát, mặc định 27, hợp lệ từ 0 đến 27.

```http
GET /predictions/AAA/2014J/class-statistics?cutoff_day=27
```

Response gồm `code_module`, `code_presentation`, `cutoff_day`, `student_count`, `source` (`oulad_active_registrations`), `includes_current_student` (`true`), `metrics` và `daily`.

| Khóa trong `metrics`       | Ý nghĩa                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `total_clicks`             | Tổng lượt tương tác đến ngày quan sát, gồm ngày trước khi bắt đầu học phần, giống chỉ số trong hồ sơ |
| `active_days`              | Số ngày có tương tác từ ngày 0 đến ngày quan sát                                                     |
| `average_score`            | Trung bình của điểm trung bình từng sinh viên có điểm; mỗi sinh viên có trọng số như nhau            |
| `submitted_assignments`    | Số bài đã nộp, cả hạn nộp và ngày nộp không sau ngày quan sát                                        |
| `clicks_weeks_1_2`         | Tổng tương tác ngày 0–13, giới hạn bởi ngày quan sát                                                 |
| `clicks_weeks_3_4`         | Tổng tương tác ngày 14 đến ngày quan sát                                                             |
| `days_since_last_activity` | Khoảng cách tới lần hoạt động cuối trong cửa sổ biểu đồ từ -14 đến ngày quan sát                     |

Mỗi chỉ số có dạng `{ "mean": 69.653125, "sample_size": 320, "missing_count": 28 }`. `mean` là `null` nếu không có mẫu; thiếu điểm và chưa ghi nhận hoạt động không bị thay bằng 0. Các chỉ số đếm vẫn tính cả sinh viên không tương tác/không nộp bài. `daily` chứa `{ "day": -14, "mean_clicks": 1.5 }` cho từng ngày đến ngày quan sát, tính trên toàn bộ lớp, kể cả sinh viên không tương tác trong ngày.

Tập lớp được lấy từ **toàn bộ đăng ký học**, cùng học phần và kỳ học: đăng ký không sau ngày quan sát (ngày đăng ký trống được giữ), loại người đã rút học tính đến ngày đó. Không giới hạn theo số hồ sơ dự đoán hiện có trong DB. Không loại riêng sinh viên đang xem khỏi trung bình lớp. Không sử dụng nhãn kết quả cuối kỳ hay hoạt động sau ngày quan sát. API chỉ trả dữ liệu tổng hợp, không có mã sinh viên.

Endpoint ghi audit `class_statistics`; cache theo lớp, ngày và dấu thời gian/kích thước của bốn file nguồn, tối đa 32 tập kết quả. Lỗi: 401 chưa đăng nhập; 404 không có lớp đang học tại ngày yêu cầu; 422 ngày ngoài phạm vi; 503 thiếu/chưa cấu hình dữ liệu nguồn. Lỗi so sánh không làm mất dữ liệu hồ sơ sinh viên trên giao diện.

## 1.16 `GET /admin/statistics` — thống kê vận hành quản trị

Chỉ quản trị viên có Bearer token được truy cập. Cố vấn nhận 403, chưa đăng nhập nhận 401; chưa cấu hình DB nhận 503. Không cần migration.

Dữ liệu được tổng hợp trực tiếp từ `llm_calls` và `briefs` trong cùng một câu SQL (cùng snapshot), không dùng counter trong bộ nhớ nên không mất sau khi API khởi động lại. `scope` = `all_time`, `generated_at` là thời điểm đọc UTC.

```json
{
  "scope": "all_time",
  "generated_at": "2026-12-10T16:40:36Z",
  "llm": {
    "total_calls": 41,
    "successful_calls": 27,
    "validation_failed_calls": 8,
    "api_error_calls": 6,
    "success_rate": 0.6585365854,
    "average_success_latency_ms": 4070.1481
  },
  "briefs": {
    "total": 11,
    "accepted": 2,
    "rejected": 1,
    "awaiting_review": 8,
    "reviewed": 3,
    "with_llm_calls": 11,
    "acceptance_rate": 0.6666666667,
    "llm_call_rate": 1.0
  }
}
```

- `success_rate` = yêu cầu có trạng thái `ok` / tổng dòng nhật ký LLM; gồm yêu cầu chat, tạo brief và tổng hợp hội thoại. Đây là yêu cầu được ứng dụng ghi nhận, không phải số lần HTTP tới từng provider hoặc số retry.
- `average_success_latency_ms` chỉ lấy độ trễ của những yêu cầu thành công; không có yêu cầu thành công thì `null`.
- `acceptance_rate` = `accepted / (accepted + rejected)` theo trạng thái hiện tại của mỗi mã brief. Không tính lượt thao tác accept/reject/edit trong `decisions`, không đưa brief chờ duyệt vào mẫu số. Tạo lại trên cùng mã brief chuyển trạng thái về chờ duyệt và không làm tăng tổng brief.
- `with_llm_calls` đếm số mã brief khác nhau từng có dòng liên kết trong `llm_calls`; gọi nhiều lần chỉ tính một lần, bao gồm cả lượt gọi thất bại. Tỷ lệ này thể hiện lịch sử có yêu cầu LLM, không khẳng định nội dung phiên bản hiện tại đã được AI tạo thành công.
- Các tỷ lệ trả theo thang 0–1; mẫu số bằng 0 trả `null`. Giao diện hiển thị `—`, không diễn giải thành 0% hoặc 100%.
- Phạm vi toàn bộ lịch sử đã lưu, gồm các lượt minh họa/lỗi mô phỏng nếu được ghi vào DB. Không trả nội dung hội thoại, mã sinh viên hoặc dữ liệu cá nhân. Chỉ trang tổng quan admin tải endpoint này; lỗi riêng có nút thử lại và không chặn phần còn lại.

### Biểu đồ quản trị và cửa sổ thời gian

`GET /admin/statistics?days=7` (mặc định) hoặc `?days=30` bổ sung `llm_daily`. Query nhận số nguyên 1–30; ngoài phạm vi trả 422. Các thẻ tổng số và biểu đồ cơ cấu vẫn có phạm vi `all_time`, không bị lọc bởi `days`.

`llm_daily` có `days`, `timezone` (`Asia/Ho_Chi_Minh`), `start_date`, `end_date` và `items`. Mỗi phần tử gồm `date` (YYYY-MM-DD), `total_calls`, `successful_calls`, `validation_failed_calls`, `api_error_calls`. Danh sách đi từ cũ đến mới, đủ số ngày, kể cả ngày 0 lượt. Ngày hiện tại chỉ tính các yêu cầu đã ghi nhận đến thời điểm trả dữ liệu; không lấy timestamp tương lai. Ranh giới ngày được đổi từ giờ Việt Nam sang UTC trước khi lọc `called_at`.

Giao diện có cột xếp chồng theo ngày (7/30 ngày và bảng dữ liệu thu gọn), biểu đồ vòng kết quả LLM và biểu đồ vòng trạng thái brief. Phần trăm cơ cấu brief lấy trên **toàn bộ brief**, gồm cả chờ duyệt; khác với tỷ lệ chấp nhận ở thẻ thống kê, vốn chỉ tính trên số đã duyệt. Không có dữ liệu thì hiển thị trạng thái trống, không tạo dữ liệu giả. Bộ lọc ngày được giữ khi làm mới dashboard.

## 1.17 Sổ theo dõi hỗ trợ và lịch sử hồ sơ

Cả ba endpoint thuộc nhóm `/predictions`, yêu cầu đăng nhập cố vấn hoặc quản trị viên. Sổ dùng chung theo **học phần + kỳ học + mã sinh viên**, không phụ thuộc vào phiên chat. Ghi chú được lưu trong DB, không gửi tới LLM; các thao tác này không thay đổi dự đoán hoặc tự liên hệ sinh viên.

### `GET /predictions/{m}/{p}/{s}/support`

Trả `{status, actions, version, updated_at, updated_by}`. Hồ sơ chưa có sổ trả `not_contacted`, `actions: []`, `version: 0`, hai trường cập nhật `null`; GET không tạo bản ghi. Hồ sơ không tồn tại trả 404.

Trạng thái: `not_contacted` (Chưa liên hệ), `contacted` (Đã trao đổi), `following_up` (Đang theo dõi), `closed` (Kết thúc hỗ trợ). Cố vấn có thể đổi lại trạng thái khi tiếp tục hỗ trợ; đây là trạng thái công việc, độc lập với mức nguy cơ học tập.

### `POST /predictions/{m}/{p}/{s}/support`

```json
{
  "status": "following_up",
  "actions": ["one_to_one", "study_plan", "monitor_progress"],
  "note": "Đã trao đổi về tiến độ bài tập và thống nhất hướng theo dõi tiếp.",
  "expected_version": 0,
  "request_id": "ddaf05d9-c851-4b6f-b03d-426858d5e80e"
}
```

`actions` nhận các mã: `contact_student`, `one_to_one`, `study_plan`, `learning_resources`, `refer_support`, `monitor_progress`, `other`. Ghi chú tối đa 4.000 ký tự, được trim; không chấp nhận NUL/Unicode hỏng. Trạng thái, hành động và định dạng UUID được kiểm tra ở backend.

Mỗi lần lưu hợp lệ cập nhật sổ hiện tại, tăng `version` và thêm một ghi nhận bất biến vào `support_entries`, cùng audit `support_record`, trong **một transaction**. Audit chỉ chứa metadata, không chép nội dung ghi chú. Không có API sửa/xóa ghi nhận cũ; chỉnh lại bằng một ghi nhận mới.

Response gồm trạng thái sổ và `saved_entry_id`, `replayed`. `expected_version` phải khớp phiên bản mới nhất; lệch trả 409 `support_version_conflict`. Gửi lại cùng UUID và cùng payload/actor được xử lý idempotent; UUID dùng lại với nội dung hoặc hồ sơ khác trả 409 `support_request_reused`. Không có ghi chú/thay đổi trả 400 `support_no_changes`; dữ liệu sai trả 422. Khi xung đột, giao diện giữ ghi chú đang viết, cho tải trạng thái mới trước khi lưu lại.

### `GET /predictions/{m}/{p}/{s}/history?limit=20&offset=0`

Trả `{items, limit, offset, has_more, snapshot_at}`. `limit` 1–50, `offset` 0–5000; có thể truyền lại `snapshot_at` (ISO có timezone) khi xem các trang tiếp theo để loại sự kiện được thêm sau lần tải đầu. Mới nhất trước, sắp ổn định theo thời gian và mã sự kiện.

Mỗi sự kiện có `event_id`, `kind`, `occurred_at`, `title`, `actor_name`, `note`, `status`, `previous_status`, `actions`, `brief_id`, `brief_version`. Các loại: `support_update`, `prediction_updated`, `brief_created`, `brief_edited`, `brief_decision`.

Nguồn: ghi nhận hỗ trợ; lịch sử cập nhật dự đoán đã xác nhận; dữ liệu hiện tại của hồ sơ; audit tạo/chỉnh sửa/tổng hợp bản tóm tắt; quyết định và phản hồi cố vấn. Lượt xem, bản rescore chưa xác nhận và nội dung hội thoại riêng không được đưa vào dòng thời gian. Các join đều giới hạn theo đủ ba khóa hồ sơ, kể cả khi trùng mã sinh viên giữa học phần.

Bản tóm tắt cũ không có audit được hiển thị bằng mốc bản ghi hiện có. Vì việc tạo lại thay nội dung trên cùng mã brief, lịch sử hiển thị mốc tạo/chỉnh sửa và phiên bản đã ghi trong audit, **không phục dựng nội dung phiên bản cũ**. Liên kết trong dòng thời gian mở bản tóm tắt hiện tại.

Cần migration `6d7e8f901234` để thêm `support_cases` và `support_entries`; không thay đổi DDL của `ml_predictions`. Trong chế độ mock, dữ liệu hỗ trợ chỉ tồn tại trong bộ nhớ cho phiên minh họa.

## 2. Trạng thái tích hợp và chế độ minh họa

| Tính năng                                                 | Backend                                      | Quy ước frontend đến khi backend sẵn sàng                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth** (POST /auth/login, JWT, RBAC)                    | ✅ Implemented                               | See Authentication above.                                                                                                                                                                                                                                                                                                                     |
| **Briefs** (generate/read/decide, M8)                     | ✅ Đã có (§1.7–§1.9)                         | Real mode: `generateBrief`/`saveBriefDecision` gọi thẳng `/briefs/*`; `fallback_review`/`unavailable` hiển thị nhãn "Brief dự phòng — LLM không khả dụng". Mock mode (demo) giữ mock briefs.                                                                                                                                                  |
| **Brief edit** (PUT /briefs/{brief_id}, §1.10)            | ✅ Đã có (§1.10)                             | Real mode: `editBrief` gọi thẳng `PUT /briefs/{id}` (edit không đổi version/status; `edited_at` reset về null khi regenerate). Mock mode giữ hành vi demo tương ứng.                                                                                                                                                                          |
| **Evaluations** (scorecard 3 gates, §1.11)                | ✅ Đã có (§1.11)                             | Real mode: `listEvaluations`/`getEvaluation` gọi thẳng `/evaluations*`. Mock mode: 2 runs demo cứng (1 pass trọn, 1 có warn + fail) với nội dung tiếng Việt.                                                                                                                                                                                  |
| **Audit logs** (GET /audit-logs, §1.12)                   | ✅ Đã có (§1.12)                             | Real mode: `listAuditLogs` gọi thẳng `/audit-logs*` — 503 `database_not_configured` → error state + Thử lại. Mock mode: ~14 bản ghi demo (2 actor + 1 bản ghi hệ thống) hỗ trợ filter action/entity, độ trễ 300–700ms. Trang `/audit` chỉ hiển thị cho vai **Quản trị**.                                                                      |
| **Student activity** (GET /predictions/…/activity, §1.13) | ✅ Đã có (§1.13)                             | Real mode: `getStudentActivity` gọi thẳng `/predictions/{m}/{p}/{s}/activity` — 404 `student_not_found` → ẩn card, 503 `oulad_data_not_configured` → dòng nhỏ "Không tải được dữ liệu hành vi". Mock mode: data hành vi sinh deterministic theo status dự đoán (insufficient_data ≈ 0 · scored rủi ro cao → tuần 3–4 rơi mạnh · còn lại đều). |
| **ML refresh** (xem trước/xác nhận/lịch sử, §1.14)        | ✅ Đã có; cần migration và cấu hình artifact | Real mode gọi ba API; mock ghi rõ minh họa, không gọi ML thật.                                                                                                                                                                                                                                                                                |
| **Admin import/batches**                                  | ❌                                           | Không có UI.                                                                                                                                                                                                                                                                                                                                  |

Khi backend bổ sung endpoint, cập nhật mục này + `contracts/api.ts` theo đúng trình tự: backend merge → OpenAPI review → frontend sync. Frontend không tự chế endpoint.

---

## 3. Mapping tính năng frontend TODO.md ↔ trạng thái

| Tính năng (TODO.md)                                          | Trạng thái sau bản này                                                                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| API client: base URL, typed error, timeout                   | ✅ real client (timeout 15s, AbortController)                                                                                                       |
| Login/session expiry/logout                                  | ✅ JWT session with server role refresh                                                                                                             |
| Priority queue, filters, pagination                          | ✅ real API (sort mặc định `risk_score` DESC do backend)                                                                                            |
| Student profile: disclaimer, signal attribution, uncertainty | ✅ real API                                                                                                                                         |
| Cập nhật dự đoán và lịch sử                                  | ✅ real API §1.14; kiểm tóm tắt cũ, mock minh họa riêng                                                                                             |
| Brief generate/read/edit/accept/reject                       | ✅ real API M8 (generate + decide + GET read + edit `PUT /briefs/{id}` §1.10)                                                                       |
| Evaluations dashboard (scorecard data/ml/llm)                | ✅ trang `/evaluations` — real API §1.11 + mock demo 2 runs                                                                                         |
| Nhật ký hệ thống (`/audit`, admin-only)                      | ✅ trang `/audit` — GET /audit-logs §1.12; mock demo riêng                                                                                          |
| States: insufficient-data, manual-review, API error          | ✅ đủ 4 status + error states                                                                                                                       |
| Route advisor-only                                           | ✅ client-side guard theo vai (§1.12 + App.tsx): Cố vấn → hàng đợi; Quản trị → đánh giá + nhật ký; vào nhầm route → trang "Không có quyền truy cập" |
| Component tests, a11y, container                             | Có kiểm thử render/control và kiểm tra bàn phím thủ công; kiểm toán khả năng tiếp cận đầy đủ và container là bước tiếp theo.                        |

### Chặn suy luận khi ML chưa chắc chắn

Với `manual_review`, backend không gọi LLM ở cả tạo tóm tắt, chat và chốt hội thoại. Tóm tắt trả `fallback_review`, `provisional: true`, không có lý do hoặc đề xuất can thiệp; chỉ yêu cầu cố vấn xác minh và bổ sung dữ liệu. Chat trả thông báo cố định `[TẠM THỜI]`, không dùng token. `insufficient_data` tiếp tục bỏ qua LLM. Chế độ mock áp dụng cùng quy tắc. Kết quả đã lưu trước thay đổi vẫn là lịch sử; cần tạo lại tóm tắt để nhận chính sách mới.
