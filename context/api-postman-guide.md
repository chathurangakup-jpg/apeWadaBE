# ApeWada API and Postman Guide

This guide documents the APIs currently mounted by the backend and provides a Postman test flow with example requests. It follows the existing JavaScript/Express implementation.

## 1. Postman Setup

Start the backend with `npm run dev`. The default base URL is:

```text
http://localhost:4000
```

Create a Postman environment with these variables:

| Variable         | Value                                                              |
| ---------------- | ------------------------------------------------------------------ |
| `baseUrl`        | `http://localhost:4000`                                            |
| `customerToken`  | Token from customer login                                          |
| `workerToken`    | Token from worker login                                            |
| `adminToken`     | Token for an admin account provisioned outside public registration |
| `customerId`     | Customer user UUID                                                 |
| `workerId`       | Worker user UUID                                                   |
| `jobId`          | Job UUID                                                           |
| `categoryId`     | Active category UUID                                               |
| `bookingId`      | Booking UUID                                                       |
| `reviewId`       | Review UUID                                                        |
| `conversationId` | Conversation UUID                                                  |
| `notificationId` | Notification UUID                                                  |

For protected endpoints, choose **Authorization > Bearer Token** and set the token appropriate to the caller. Requests with JSON bodies should use `Content-Type: application/json` and **Body > raw > JSON**.

Public registration does not allow creating an ADMIN. Use an admin account provisioned by seed or directly in the database.

## 2. Endpoint Inventory

### Authentication

| Method | Path                 | Access | Purpose                       |
| ------ | -------------------- | ------ | ----------------------------- |
| POST   | `/api/auth/register` | Public | Register a CUSTOMER or WORKER |
| POST   | `/api/auth/login`    | Public | Login and receive a JWT       |

### User Profile

| Method | Path                            | Access        | Purpose                                                                 |
| ------ | ------------------------------- | ------------- | ----------------------------------------------------------------------- |
| GET    | `/api/user/getData`             | Public        | Get categories, top five rated workers, and ten recent open jobs        |
| GET    | `/api/user/me`                  | Authenticated | Get account and role-specific profile                                   |
| PATCH  | `/api/user/me`                  | Authenticated | Update name, phone, or preferred language                               |
| PATCH  | `/api/user/me/customer-profile` | CUSTOMER      | Update customer profile                                                 |
| PATCH  | `/api/user/me/worker-profile`   | WORKER        | Update worker profile, categories, experience, education, and portfolio |
| PATCH  | `/api/user/me/password`         | Authenticated | Change password                                                         |
| PATCH  | `/api/user/me/deactivate`       | Authenticated | Deactivate own account                                                  |

The current user prefix is `/api/user` (singular). Profile image upload is not currently mounted as an API.
Use a new email address and phone number each time you rerun registration because both are unique in the database. Replace the example values if they already exist.

### Public Dashboard Data

**GET** `{{baseUrl}}/api/user/getData`

No authorization or body is required. The response shape is:

```json
{
  "success": true,
  "message": "Public data retrieved successfully",
  "data": {
    "categories": [],
    "topRatedWorkers": [],
    "recentJobs": []
  }
}
```

`data.recentJobs` only includes jobs with status `OPEN`; pending-approval, in-progress, completed, and other job statuses are not returned.
Each recent job includes the customer's `budget`.

Only active categories, active approved workers with ratings, and recent OPEN jobs are included. The endpoint accepts no query parameters.

Examples for the current user's update endpoints:

**PATCH** `{{baseUrl}}/api/user/me`

```json
{
  "name": "Updated Customer",
  "phone": "+94770000003",
  "preferredLanguage": "SI"
}
```

**PATCH** `{{baseUrl}}/api/user/me/customer-profile` (customer token):

```json
{
  "address": "123 Main Street",
  "district": "Colombo",
  "city": "Dehiwala",
  "venue": "My home"
}
```

**PATCH** `{{baseUrl}}/api/user/me/password`:

```json
{
  "currentPassword": "Password123!",
  "newPassword": "NewPassword123!"
}
```

**PATCH** `{{baseUrl}}/api/user/me/deactivate` has no body. This deactivates the test account, so do it last; that account will no longer be able to log in.

### Admin

All routes require an authenticated ADMIN token.

| Method | Path                                    | Purpose                                    |
| ------ | --------------------------------------- | ------------------------------------------ |
| GET    | `/api/admin/categories`                 | List categories                            |
| POST   | `/api/admin/categories`                 | Create category                            |
| PATCH  | `/api/admin/categories/:id`             | Update category fields                     |
| DELETE | `/api/admin/categories/:id`             | Delete a category                          |
| PATCH  | `/api/admin/jobs/:jobId/approval`       | Approve or reject a pending job            |
| PATCH  | `/api/admin/workers/:workerId/approval` | Approve or reject a pending worker profile |
| GET    | `/api/admin/users`                      | List registered customers and workers      |
| GET    | `/api/admin/customers/:customerId`     | View complete customer details             |
| GET    | `/api/admin/workers`                    | List all workers                           |
| GET    | `/api/admin/workers/:workerId`          | Get complete worker details                |
| GET    | `/api/admin/getAllJobs`                 | List all jobs created by customers         |
| GET    | `/api/admin/jobs/:jobId`                | View complete job details                  |
| PATCH  | `/api/admin/users/:userId`              | Update account and profile details         |
| GET    | `/api/admin/bookings`                   | List all booking requests and booking status history |
| GET    | `/api/admin/bookings/:bookingId`         | View one booking with customer, worker, cancellation, and review data |
| PATCH  | `/api/admin/bookings/:bookingId`         | Edit booking date, time, description, or budget |
| DELETE | `/api/admin/bookings/:bookingId`         | Delete an eligible booking                 |
| GET    | `/api/admin/reviews`                    | List all customer reviews                  |
| GET    | `/api/admin/reviews/:reviewId`          | View one customer review                   |
| PATCH  | `/api/admin/reviews/:reviewId`          | Edit a review rating and/or comment        |
| DELETE | `/api/admin/reviews/:reviewId`          | Delete a customer review                   |

Use `GET /api/admin/users?role=CUSTOMER` or `?role=WORKER` to filter the directory; omit `role` to list both. The response includes account details and a role-specific `profile`. Worker profiles include categories, experience, education, portfolio, approval/availability status, and rating totals. Password hashes are never returned.
Use `GET {{baseUrl}}/api/admin/getAllJobs` with an ADMIN Bearer token to retrieve every customer-created job in `data.jobs`, including the customer's ID, name, email, avatar path, category, approval status, and images.
Use `GET {{baseUrl}}/api/admin/customers/{{customerId}}` to retrieve one
customer's account, profile, jobs, bookings, and reviews. Use
`GET {{baseUrl}}/api/admin/jobs/{{jobId}}` to retrieve one complete job with
its customer, images, worker quotations, bookings, cancellations, and reviews.
Both endpoints require an ADMIN Bearer token and return `404 Not Found` when
the customer or job does not exist.

Customer details request:

**GET** `{{baseUrl}}/api/admin/customers/{{customerId}}`

No request body is required. The response is returned in `data.customer`:

```json
{
  "success": true,
  "data": {
    "customer": {
      "id": "customer-uuid",
      "role": "CUSTOMER",
      "name": "Postman Customer",
      "email": "postman.customer@example.com",
      "phone": "+94770000001",
      "preferredLanguage": "EN",
      "avatarPath": null,
      "isActive": true,
      "profile": {
        "address": "123 Main Street",
        "district": "Colombo",
        "city": "Dehiwala",
        "venue": "My home"
      },
      "jobs": [],
      "bookings": [],
      "reviews": []
    }
  }
}
```

Job details request:

**GET** `{{baseUrl}}/api/admin/jobs/{{jobId}}`

The response is returned in `data.job`:

```json
{
  "success": true,
  "data": {
    "job": {
      "id": "job-uuid",
      "customerId": "customer-uuid",
      "title": "Repair kitchen sink",
      "description": "Kitchen sink is leaking.",
      "categoryId": "category-uuid",
      "categoryNameEn": "Plumbing",
      "categoryNameSi": "Plumbing",
      "categorySlug": "plumbing",
      "district": "Colombo",
      "city": "Dehiwala",
      "venue": "My home",
      "budget": 30000,
      "preferredDate": "2026-12-20",
      "status": "OPEN",
      "approvedBy": "admin-uuid",
      "approvedAt": "2026-12-08T10:00:00.000Z",
      "rejectionReason": null,
      "customer": {
        "id": "customer-uuid",
        "name": "Postman Customer",
        "email": "postman.customer@example.com",
        "phone": "+94770000001",
        "avatarPath": null
      },
      "images": [],
      "requests": [],
      "bookings": [],
      "reviews": []
    }
  }
}
```

Update a user with **PATCH** `{{baseUrl}}/api/admin/users/{{userId}}`. Only fields appropriate for that account role are accepted. Supported account fields are `name`, `email`, `phone`, `preferredLanguage`, and `isActive`; customer profile fields are `address`, `district`, `city`, and `venue`; worker scalar profile fields are `bio`, `experienceYears`, `educationSummary`, `district`, `city`, and `venue`.

Customer example:

```json
{
  "name": "Updated Customer Name",
  "phone": "+94770000003",
  "isActive": true,
  "district": "Colombo",
  "city": "Dehiwala",
  "address": "123 Main Street"
}
```

Worker example:

```json
{
  "email": "updated.worker@example.com",
  "bio": "Experienced residential plumber.",
  "experienceYears": 9,
  "district": "Colombo"
}
```

Approval decisions must use the existing worker/job approval endpoints. This update API does not change roles, passwords, worker approval, or cached ratings. Duplicate email/phone values return `409 Conflict`.

Admin booking management uses the complete booking lifecycle:
`PENDING_CONFIRMATION`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, and
`CANCELLED`. `GET /api/admin/bookings` returns every booking, including
customer/worker details, linked job details, cancellation information, and
the linked review when one exists. The booking update endpoint edits only
schedule/details (`scheduledDate`, `startTime`, `endTime`, `description`, and
`budget`); worker accept/reject and work-status transitions remain on the
worker endpoints. A booking can be deleted only when it has no review or
cancellation record and is in `PENDING_CONFIRMATION` or `CANCELLED` status.

Edit a booking with **PATCH** `{{baseUrl}}/api/admin/bookings/{{bookingId}}`:

```json
{
  "scheduledDate": "2026-12-20",
  "startTime": "09:00",
  "endTime": "12:00",
  "description": "Admin-adjusted appointment details",
  "budget": 25000
}
```

List all bookings:

**GET** `{{baseUrl}}/api/admin/bookings`

Get one booking:

**GET** `{{baseUrl}}/api/admin/bookings/{{bookingId}}`

No request body is required. A successful response is returned in
`data.booking`:

```json
{
  "success": true,
  "data": {
    "booking": {
      "id": "booking-uuid",
      "jobId": "job-uuid",
      "jobTitle": "Repair kitchen sink",
      "customerId": "customer-uuid",
      "customerName": "Postman Customer",
      "customerEmail": "postman.customer@example.com",
      "customerPhone": "+94770000001",
      "workerId": "worker-uuid",
      "workerName": "Postman Worker",
      "workerEmail": "postman.worker@example.com",
      "workerPhone": "+94770000002",
      "budget": 25000,
      "jobBudget": 30000,
      "scheduledDate": "2026-12-20",
      "startTime": "09:00:00",
      "endTime": "12:00:00",
      "description": "Repair the kitchen sink",
      "status": "CONFIRMED",
      "confirmedAt": "2026-12-08T10:30:00.000Z",
      "createdAt": "2026-12-08T09:00:00.000Z",
      "updatedAt": "2026-12-08T10:30:00.000Z",
      "cancellation": null,
      "review": null
    }
  }
}
```

`cancellation` contains `id`, `cancelledBy`, `cancelledByRole`, `reason`,
and `cancelledAt` when the booking was cancelled. `review` contains the
review `id`, `rating`, `comment`, `createdAt`, and `updatedAt` when a review
exists. If the booking does not have a linked job, `jobId`, `jobTitle`, and
`jobBudget` are `null`. A missing booking returns `404 Not Found`.

Delete an eligible booking:

**DELETE** `{{baseUrl}}/api/admin/bookings/{{bookingId}}`

Admin review management recalculates the worker's `averageRating` and
`reviewCount` after every edit or deletion. Update either field, or both, with
**PATCH** `{{baseUrl}}/api/admin/reviews/{{reviewId}}`:

```json
{
  "rating": 4,
  "comment": "Updated by administrator after moderation."
}
```

List, inspect, or delete reviews with:

```text
GET    {{baseUrl}}/api/admin/reviews
GET    {{baseUrl}}/api/admin/reviews/{{reviewId}}
DELETE {{baseUrl}}/api/admin/reviews/{{reviewId}}
```

### Customer

All routes require authentication. `GET /api/customer/getAllJobs` and `GET /api/customer/getJobById/:jobId` are available to authenticated CUSTOMER and WORKER users; all other routes in this section require a CUSTOMER token.

| Method | Path                                       | Purpose                                                     |
| ------ | ------------------------------------------ | ----------------------------------------------------------- |
| GET    | `/api/customer/getAllJobs`                 | List jobs with category, customer, and image details        |
| GET    | `/api/customer/getJobById/:jobId`          | Get one job with category, customer, and image details      |
| GET    | `/api/customer/jobs`                       | List jobs created by the authenticated customer             |
| POST   | `/api/customer/jobs`                       | Create a job with a customer budget; initial status is PENDING_APPROVAL |
| PATCH  | `/api/customer/jobs/:id`                   | Update an owned pending job, including its budget            |
| DELETE | `/api/customer/jobs/:id`                   | Remove an owned pending job                                 |
| GET    | `/api/customer/jobs/:id/requests`          | List quotations for an owned job                            |
| POST   | `/api/customer/bookings`                   | Request a booking with a worker; one active request per worker/job |
| GET    | `/api/customer/bookings`                   | List booking requests created by the authenticated customer |
| PATCH  | `/api/customer/bookings/:bookingId/cancel` | Cancel a confirmed/in-progress booking with a reason        |
| POST   | `/api/customer/bookings/:bookingId/review` | Review the worker after a linked job is completed           |

`GET /api/customer/getAllJobs` returns only jobs with status `OPEN` in `data.jobs`. Each job includes its `budget`, category details, customer ID, name, email, avatar path, and images. Pending-approval, in-progress, completed, and other job statuses are excluded. The admin job list also includes each job's `budget`.
Use `GET {{baseUrl}}/api/customer/getJobById/{{jobId}}` to retrieve one job by ID; the job object is returned in `data.job` with its `budget`, customer ID, name, email, and avatar path.
Use `GET {{baseUrl}}/api/customer/jobs` with a CUSTOMER Bearer token to retrieve only that customer's created jobs in `data.jobs`, including all statuses, budgets, and job images.

### Worker

All routes require authentication. `GET /api/worker/getAllWorkers` and `GET /api/worker/getWorkerById/:workerId` are available to authenticated WORKER and CUSTOMER users; all other routes in this section require a WORKER token.

| Method | Path                                      | Purpose                                                   |
| ------ | ----------------------------------------- | --------------------------------------------------------- |
| GET    | `/api/worker/getAllWorkers`               | List active, approved workers with profile details        |
| GET    | `/api/worker/getWorkerById/:workerId`     | Get one active, approved worker with full profile details; own profile includes booking requests |
| POST   | `/api/worker/jobs/:jobId/requests`        | Submit a quotation for an OPEN job                        |
| GET    | `/api/worker/jobs/:jobId/requests`        | Get the authenticated worker's quotation for a job       |
| PATCH  | `/api/worker/jobs/:jobId/requests`        | Update the worker's pending quotation for an OPEN job    |
| DELETE | `/api/worker/jobs/:jobId/requests`        | Withdraw the worker's pending quotation                  |
| GET    | `/api/worker/booking-requests`            | List booking requests sent to the worker                  |
| GET    | `/api/worker/customers/:customerId`       | Get customer and booking details for a customer who has booked this worker |
| PATCH  | `/api/worker/bookings/:bookingId/respond` | Accept or reject a pending booking request                |
| PATCH  | `/api/worker/bookings/:bookingId/status`  | Move a confirmed booking to IN_PROGRESS or COMPLETED      |
| PATCH  | `/api/worker/bookings/:bookingId/cancel`  | Cancel a confirmed/in-progress booking with a reason      |
| GET    | `/api/worker/availability`                | List worker availability entries                          |
| POST   | `/api/worker/availability`                | Add one or more availability entries                      |
| PATCH  | `/api/worker/availability-status`         | Set the worker profile status to AVAILABLE or UNAVAILABLE |

`GET /api/worker/getAllWorkers` returns the workers array in `data.workers`. Each worker includes profile details, categories, experience, education, and portfolio entries.
Use `GET {{baseUrl}}/api/worker/getWorkerById/{{workerId}}` to retrieve one worker by ID; the worker object is returned in `data.worker` and includes their reviews, `bookingRequests`, and `booked_slots`. Each review includes `bookingDescription` from the linked booking, when available. `bookingRequests` contains the worker's booking history across statuses. `booked_slots` contains upcoming/current pending, confirmed, or in-progress time slots, with booking ID, date, start/end time, and `is_fully_booked` (true for an all-day slot).

Worker `GET /api/user/me` includes the same booking history in `data.profile.bookingRequests`, with customer and booking details. Customer fields include `customerId`, `customerName`, and `customerPhone`; booking fields include `workerId`, `jobId`, `jobTitle`, `scheduledDate`, `startTime`, `endTime`, `status`, `confirmedAt`, `createdAt`, and `updatedAt`.

Use `workerToken` to retrieve a customer's account/profile details when that customer has a booking with the authenticated worker:

**GET** `{{baseUrl}}/api/worker/customers/{{customerId}}`

The response returns the customer in `data.customer`, including account details, customer profile (`address`, `district`, `city`, `venue`), and `bookingRequests` with all statuses. A booking cancelled by the customer includes a `cancellation` object with its reason and cancellation metadata; otherwise `cancellation` is `null`. Customer `GET /api/user/me` also includes their bookings in `data.profile.bookingRequests` with the same cancellation details. This endpoint is worker-only and returns `404` when the customer does not exist or has no booking relationship with the authenticated worker.

### Conversations

All routes require an authenticated CUSTOMER or WORKER participant.

| Method | Path                                          | Purpose                                              |
| ------ | --------------------------------------------- | ---------------------------------------------------- |
| POST   | `/api/conversations`                          | Create or return a conversation; `jobId` is optional |
| GET    | `/api/conversations`                          | List the current user's conversations                |
| GET    | `/api/conversations/:conversationId/messages` | Read text-message history                            |
| POST   | `/api/conversations/:conversationId/messages` | Send a text message                                  |
| PATCH  | `/api/conversations/:conversationId/read`     | Mark incoming messages as read                       |

Image/file messages are not supported in this stage.

### Notifications and Push Tokens

All routes require authentication and operate only on the current user's records.

| Method | Path                                      | Purpose                                                                           |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/api/notifications`                      | List notifications; supports `limit`, `unreadOnly`, and `before` query parameters |
| PATCH  | `/api/notifications/:notificationId/read` | Mark one notification as read                                                     |
| PATCH  | `/api/notifications/read-all`             | Mark all notifications as read                                                    |
| POST   | `/api/notifications/push-tokens`          | Register an Expo push token                                                       |
| DELETE | `/api/notifications/push-tokens`          | Deactivate a registered Expo push token                                           |

### Internal Socket Test Routes

These routes are enabled only when `NODE_ENV` is not `production`. They require a valid Bearer token and are intended for development socket-event testing, not normal application calls.

| Method | Path                            | Body shape                                                             |
| ------ | ------------------------------- | ---------------------------------------------------------------------- |
| POST   | `/internal/socket/emit-message` | `{ "conversationId": "...", "message": {}, "participantIds": [] }`     |
| POST   | `/internal/socket/emit-read`    | `{ "conversationId": "...", "readerId": "...", "participantIds": [] }` |
| POST   | `/internal/socket/emit-created` | `{ "conversation": {}, "participantIds": [] }`                         |

## 3. Postman Test Data

### 3.1 Register Test Users

Register a customer:

**POST** `{{baseUrl}}/api/auth/register`

```json
{
  "name": "Postman Customer",
  "email": "postman.customer@example.com",
  "phone": "+94770000001",
  "password": "Password123!",
  "role": "CUSTOMER",
  "preferredLanguage": "EN"
}
```

Register a worker:

**POST** `{{baseUrl}}/api/auth/register`

```json
{
  "name": "Postman Worker",
  "email": "postman.worker@example.com",
  "phone": "+94770000002",
  "password": "Password123!",
  "role": "WORKER",
  "preferredLanguage": "EN"
}
```

Save each returned `data.user.id` in `customerId` or `workerId`. New workers start with `PENDING` approval and cannot submit quotations until an admin approves them.

### 3.2 Login and Save Tokens

**POST** `{{baseUrl}}/api/auth/login`

```json
{
  "email": "postman.customer@example.com",
  "password": "Password123!"
}
```

Copy `data.token` into `customerToken`. Repeat with the worker's email and save `data.token` as `workerToken`. The login response uses the key `token`.

### 3.3 Get the Current User

Use either user's token.

**GET** `{{baseUrl}}/api/user/me`

No body. The response contains `data.user` and `data.profile`.

### 3.4 Create a Category as Admin

Use `adminToken`.

**POST** `{{baseUrl}}/api/admin/categories`

```json
{
  "nameEn": "Plumbing",
  "nameSi": "Plumbing",
  "slug": "plumbing",
  "icon": "wrench",
  "isActive": true
}
```

Save `data.category.id` as `categoryId`. English name and slug must be unique. For a real Sinhala category, use its Sinhala translation in `nameSi`.

Update an existing category with **PATCH** `{{baseUrl}}/api/admin/categories/{{categoryId}}`:

```json
{
  "nameSi": "Updated Sinhala category name",
  "isActive": true
}
```

Delete an existing category with **DELETE** `{{baseUrl}}/api/admin/categories/{{categoryId}}`.
No request body is required. The category must not be used by workers or jobs; otherwise the API returns `409 Conflict`.

List all categories with **GET** `{{baseUrl}}/api/admin/categories`. The response is returned in `data.categories`.

### 3.5 Get Complete Worker Details as Admin

Use `adminToken` and a worker UUID. To list worker accounts first, use **GET** `{{baseUrl}}/api/admin/workers` and save a worker's `data.workers[].id`.

**GET** `{{baseUrl}}/api/admin/workers/{{workerId}}`

The response is returned in `data.worker` and includes the worker account and profile, categories, experiences, education, portfolio, reviews, job requests, bookings, booking dates, and availability entries. This endpoint can return workers in any account or approval state.

### 3.6 Approve the Worker

Use `adminToken` and the saved `workerId`.

**PATCH** `{{baseUrl}}/api/admin/workers/{{workerId}}/approval`

```json
{
  "decision": "APPROVE"
}
```

Optional rejection example:

```json
{
  "decision": "REJECT",
  "reason": "Please provide clearer professional details."
}
```

### 3.7 Update the Worker Profile

Use `workerToken`.

**PATCH** `{{baseUrl}}/api/user/me/worker-profile`

```json
{
  "bio": "Experienced residential plumber.",
  "experienceYears": 8,
  "educationSummary": "NVQ Level 4",
  "district": "Colombo",
  "city": "Dehiwala",
  "venue": "Dehiwala",
  "categoryIds": ["{{categoryId}}"],
  "experiences": [
    {
      "companyName": "ABC Services",
      "jobTitle": "Plumber",
      "description": "Residential plumbing work",
      "startDate": "2018-01-01",
      "endDate": null,
      "isCurrent": true
    }
  ],
  "education": [
    {
      "institution": "Technical College",
      "qualification": "NVQ Level 4",
      "description": "Plumbing",
      "startDate": "2016-01-01",
      "endDate": "2017-12-31"
    }
  ],
  "portfolio": [
    {
      "title": "Bathroom renovation",
      "description": "Completed a bathroom plumbing renovation",
      "completedAt": "2024-06-15"
    }
  ]
}
```

Each supplied collection array replaces that collection. Omit an array to preserve its current rows; send `[]` to clear it.

### 3.8 Create a Customer Job

Use `customerToken` and `categoryId`.

**POST** `{{baseUrl}}/api/customer/jobs`

```json
{
  "title": "Repair leaking kitchen pipe",
  "description": "There is a leak under the kitchen sink.",
  "categoryId": "{{categoryId}}",
  "district": "Colombo",
  "city": "Dehiwala",
  "venue": "45 Example Road, Dehiwala",
  "preferredDate": "2026-11-15",
  "budget": 25000,
  "images": []
}
```

`budget` is required and must be positive, with at most two decimal places. The new job starts as `PENDING_APPROVAL`. Save `data.job.id` as `jobId`.

Update a pending job with **PATCH** `{{baseUrl}}/api/customer/jobs/{{jobId}}`:

```json
{
  "title": "Repair leaking kitchen pipe urgently",
  "budget": 27500,
  "preferredDate": "2026-11-16",
  "images": []
}
```

Delete is supported only while the job is pending approval: **DELETE** `{{baseUrl}}/api/customer/jobs/{{jobId}}`. Run this only on a disposable test job because it removes the pending job and its image metadata.

### 3.9 Approve the Job

Use `adminToken`.

**PATCH** `{{baseUrl}}/api/admin/jobs/{{jobId}}/approval`

```json
{
  "decision": "APPROVE"
}
```

The job becomes `OPEN`; approved workers can now submit quotations.

### 3.10 Worker Submits a Quotation

Use `workerToken`.

**POST** `{{baseUrl}}/api/worker/jobs/{{jobId}}/requests`

```json
{
  "proposedBudget": 15000,
  "message": "I can repair the pipe and replace the connector.",
  "proposedDate": "2026-11-15"
}
```

The customer receives a `NEW_JOB_REQUEST` notification. To list quotations, use `customerToken`:

**GET** `{{baseUrl}}/api/customer/jobs/{{jobId}}/requests`

The worker can also retrieve their own quotation for the job using `workerToken`. Both list endpoints exclude requests withdrawn by the worker:

**GET** `{{baseUrl}}/api/worker/jobs/{{jobId}}/requests`

Both job-request GET endpoints include the customer's `jobBudget` with each quotation. The worker response uses the same `data.requests` shape as the customer endpoint, but only includes the authenticated worker's request. The array is empty if that worker has not submitted a quotation for the job.

Update the worker's pending quotation with `PATCH` using `workerToken` and the same body as the submit request:

**PATCH** `{{baseUrl}}/api/worker/jobs/{{jobId}}/requests`

```json
{
  "proposedBudget": 16500,
  "message": "I can repair the pipe and replace the connector.",
  "proposedDate": "2026-11-16"
}
```

Withdraw the worker's pending quotation with `DELETE`:

**DELETE** `{{baseUrl}}/api/worker/jobs/{{jobId}}/requests`

The API marks it `WITHDRAWN` rather than physically removing the record. Withdrawn requests are omitted from both the worker and customer quotation lists, and the worker can resubmit later. Only pending quotations for jobs still `OPEN` can be edited or withdrawn; selected or otherwise inactive requests cannot be changed.

### 3.11 Customer Requests a Booking

Use `customerToken` and `workerId`. Both `startTime` and `endTime` are required for every booking request.
For a job-linked request, the customer can request different workers for the same job, but only one active request per worker. The same worker can be requested again after declining. Once a worker accepts, other pending requests for that job are cancelled.

**POST** `{{baseUrl}}/api/customer/bookings`

```json
{
  "jobId": "{{jobId}}",
  "workerId": "{{workerId}}",
  "scheduledDate": "2026-11-15",
  "startTime": "09:00",
  "endTime": "11:00",
  "budget": 15000,
  "description": "The bathroom sink drain is leaking and needs repair."
}
```

`budget` is required and must be positive, with at most two decimal places. Use `customerToken` to list the customer's booking requests and see whether each worker accepted or declined:

**GET** `{{baseUrl}}/api/customer/bookings`

The response contains the customer's requests in `data.requests`, including each booking's `budget`, status, worker details, job title (when job-linked), scheduled date/time, and the customer's `description`. Job-linked bookings also include `jobBudget`. Each item includes `reviewStatus`: `true` when the customer has submitted a review for that booking's job and worker, otherwise `false`. Pending requests are listed first; declined requests have status `CANCELLED`.

For a direct booking request without a job, omit `jobId`; only one active direct request per customer and worker is allowed. A new request is allowed after the previous booking is `COMPLETED` or `CANCELLED`; requests are blocked while a booking is pending confirmation, confirmed, or in progress. For a job-linked request, the worker must have a pending quotation for the job. The job may be `OPEN` or already have another worker's pending booking request. Save `data.booking.id` as `bookingId`.

Direct booking request body (no `jobId`):

```json
{
  "workerId": "{{workerId}}",
  "scheduledDate": "2026-11-20",
  "startTime": "13:00",
  "endTime": "17:00",
  "budget": 18000,
  "description": "Please inspect and repair a leaking kitchen tap."
}
```

The worker receives a booking notification. The worker's booking-request list also includes each booking's `budget` and, for job-linked requests, `jobBudget`. The same budget fields are present in booking history on `/api/user/me` and `/api/worker/customers/:customerId`. To view booking requests, use `workerToken`:

**GET** `{{baseUrl}}/api/worker/booking-requests`

### 3.12 Worker Confirms or Rejects the Booking Request

Use `workerToken` to accept:

**PATCH** `{{baseUrl}}/api/worker/bookings/{{bookingId}}/respond`

```json
{
  "decision": "ACCEPT",
  "scheduledDate": "2026-11-15",
  "startTime": "09:00",
  "endTime": "11:00"
}
```

The customer receives `BOOKING_CONFIRMED`; the booking's date/time is recorded as unavailable in the worker calendar.

To reject a still-pending booking request, send only:

```json
{
  "decision": "REJECT"
}
```

### 3.13 Complete Work and Review the Worker

After accepting a booking, the worker marks the work in progress and then completed. Use `workerToken` for both requests:

**PATCH** `{{baseUrl}}/api/worker/bookings/{{bookingId}}/status`

```json
{
  "status": "IN_PROGRESS"
}
```

When the work is finished, send the same request with:

```json
{
  "status": "COMPLETED"
}
```

For a job-linked booking, the associated job moves from `SCHEDULED` to `IN_PROGRESS` to `COMPLETED` with the booking. These transitions must happen in order.

After completion, the customer can submit one review for the worker using `customerToken`:

**POST** `{{baseUrl}}/api/customer/bookings/{{bookingId}}/review`

```json
{
  "rating": 5,
  "comment": "Arrived on time and fixed the leak."
}
```

`rating` must be an integer from 1 to 5. `comment` is optional and can be up to 3000 characters. The booking determines the customer, worker, and optional job; those IDs are not accepted in the request body. Any completed booking can be reviewed, including a direct booking without a job. Each job can be reviewed once, and each direct booking can be reviewed once. The response includes the saved review plus the worker's refreshed `averageRating` and `reviewCount`.

### 3.14 Cancel a Confirmed Booking

Cancellation is separate from rejecting a pending request. It requires a reason and can be called by the booking's customer or worker.

Customer:

**PATCH** `{{baseUrl}}/api/customer/bookings/{{bookingId}}/cancel`

Worker:

**PATCH** `{{baseUrl}}/api/worker/bookings/{{bookingId}}/cancel`

Body for either:

```json
{
  "reason": "I am unable to attend on the scheduled date."
}
```

### 3.15 Set Worker Availability

Use `workerToken`.

**POST** `{{baseUrl}}/api/worker/availability`

```json
{
  "availability": [
    {
      "availabilityDate": "2026-11-16",
      "startTime": "09:00",
      "endTime": "12:00",
      "status": "AVAILABLE"
    },
    {
      "availabilityDate": "2026-11-18",
      "status": "AVAILABLE"
    }
  ]
}
```

List availability with **GET** `{{baseUrl}}/api/worker/availability`.

Update the worker's overall availability status with **PATCH** `{{baseUrl}}/api/worker/availability-status`. This is distinct from the dated/time-based availability entries above.

```json
{
  "availabilityStatus": "AVAILABLE"
}
```

Set it back to `"UNAVAILABLE"` when the worker should no longer be shown as available. The response includes the saved status:

```json
{
  "success": true,
  "message": "Availability status updated successfully",
  "data": {
    "availabilityStatus": "AVAILABLE"
  }
}
```

### 3.16 Start a Text Conversation

Use either the customer or worker token. The other account must be the participant, and the worker must be approved. `jobId` is optional; if supplied, it must belong to the customer and be in an eligible state. There is one conversation per customer-worker pair, whether or not a job is supplied; existing conversations are reused and keep their original job context.

**POST** `{{baseUrl}}/api/conversations`

```json
{
  "participantId": "{{workerId}}"
}
```

When called with a worker token, use `"participantId": "{{customerId}}"`. Save `data.conversation.id` as `conversationId`.

Send a text message:

**POST** `{{baseUrl}}/api/conversations/{{conversationId}}/messages`

```json
{
  "content": "Hi, I would like to discuss the job details."
}
```

Read messages with **GET** `{{baseUrl}}/api/conversations/{{conversationId}}/messages?limit=50`; mark incoming messages read with **PATCH** `{{baseUrl}}/api/conversations/{{conversationId}}/read`.

### 3.17 Notifications and Push Tokens

List the current user's notifications:

**GET** `{{baseUrl}}/api/notifications?unreadOnly=true&limit=50`

Mark one read:

**PATCH** `{{baseUrl}}/api/notifications/{{notificationId}}/read`

Mark all read:

**PATCH** `{{baseUrl}}/api/notifications/read-all`

Register an Expo token:

**POST** `{{baseUrl}}/api/notifications/push-tokens`

```json
{
  "token": "ExponentPushToken[replace-with-device-token]",
  "platform": "IOS"
}
```

Deactivate it with **DELETE** `{{baseUrl}}/api/notifications/push-tokens` and body:

```json
{
  "token": "ExponentPushToken[replace-with-device-token]"
}
```

## 4. Migrations and Scope Notes

Apply database migrations in numeric order before testing the related APIs. Migration `006_create_job_requests_bookings.sql` defines the booking description for fresh databases; apply `014_add_booking_description.sql` to add it to existing databases. Other feature migrations include categories, worker profile records, availability/cancellations, conversations, direct conversations, notifications/push tokens, reviews (`011_create_reviews.sql`), active-booking uniqueness rules (`012_allow_booking_requests_for_multiple_workers.sql` and `013_allow_rebooking_after_terminal_booking.sql`), direct-booking reviews (`015_allow_reviews_for_direct_bookings.sql`), one-conversation-per-customer-worker consolidation (`016_one_conversation_per_customer_worker.sql`), and customer-set job and booking budgets (`017_add_customer_job_booking_budgets.sql`).

Admin accounts must already exist; they cannot be registered through the public auth API. Admin approval routes require `adminToken`.

The `/internal/socket/*` routes are development-only. The user avatar upload endpoint described in the original user API spec is not currently mounted.
