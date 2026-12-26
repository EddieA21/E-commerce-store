# Morrow E-commerce Store

A small Spring Boot e-commerce API with a responsive storefront served from the same application. The backend persists users, products, carts, and orders in MySQL; checkout is handled by Paystack.

## Requirements

- JDK 21 or newer
- MySQL 8 or MariaDB
- Network access on the first Maven wrapper run
- A Paystack test secret for payment checkout; an OpenRouter key is only needed for the support endpoint

## Local setup

1. Create a separate `ecommerce` database and an application user. For a local MySQL/MariaDB shell, run as an administrator:

   ```sql
   CREATE DATABASE ecommerce CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'ecommerce_app'@'localhost' IDENTIFIED BY 'choose-a-strong-local-password';
   GRANT ALL PRIVILEGES ON ecommerce.* TO 'ecommerce_app'@'localhost';
   ```

   The store's Flyway migrations create its tables at startup. This database is separate from the `metricsdb` used by the `Metricscollector` project.

2. Copy `.env.example` to `.env` and replace the database password and `JWT_SECRET`. Generate a unique JWT secret with `openssl rand -base64 32`, then paste the output as the value of `JWT_SECRET` (without shell quotes in an IntelliJ environment-variable editor). The app requires at least 32 UTF-8 bytes and will stop at startup if the secret is missing or too short. Keep `.env` local; it is ignored by Git. The `dev` profile defaults to the `ecommerce_app` user created above, but the password must match the one you set in MySQL. Spring Boot itself does not read `.env`, but this project includes `spring-dotenv` to load it during local development.

   If registration created your account but sign-in failed, do not register again. Set `JWT_SECRET` in `.env` or the IntelliJ run configuration, restart the app, then sign in using the same account.

   If launching from IntelliJ and the app still reports `root` or an empty password, open **Run → Edit Configurations…** and set `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` in the run configuration. Set the username to `ecommerce_app`; use the password assigned to that MySQL user. Do not use the MySQL administrator account for the application.

   If Flyway reports a failed migration, do not run `flyway:clean` or drop the database. After confirming the failed migration did not leave a partially-created table, run `./mvnw flyway:repair` from this directory and then start the app again. The Flyway Maven command reads the three `SPRING_DATASOURCE_*` variables from the shell environment; values in `.env` or IntelliJ are not automatically available to a separately invoked Maven command. For the failed cart migration, you can inspect the database first with:

   ```sql
   USE ecommerce;
   SHOW TABLES LIKE 'carts';
   SELECT version, description, success FROM flyway_schema_history WHERE version = '9';
   ```

   If `carts` already exists, stop and inspect it before repairing; do not drop it blindly. Otherwise, with the datasource variables exported in the same terminal, run:

   ```bash
   ./mvnw flyway:repair
   ./mvnw spring-boot:run
   ```

3. If you want store activity saved and forwarded to Datadog Logs, start `Metricscollector` separately on port `8080`. Set `METRICS_COLLECTOR_URL=http://localhost:8080/api/metrics` and set `METRICS_SERVICE_TOKEN` to the same generated secret configured in the collector. The collector's MySQL credentials and Logs-forwarding Datadog API key belong in that project's environment. Backend APM is a separate Render-only path configured below.

4. From this directory, start the store:

   ```bash
   ./mvnw spring-boot:run
   ```

   Open [http://localhost:8081](http://localhost:8081). The store uses port `8081` by default so the metrics collector can use `8080`; Render's `PORT` environment variable is honored when deployed.

## Deploy to Render

The `render.yaml` Blueprint deploys the storefront and Spring Boot API together as one Docker web service. `Metricscollector` is a separate project and is not included in this deployment.

### Provision MySQL

This application requires MySQL; do not use a PostgreSQL service without first porting the existing schema and Flyway migrations. Create a managed MySQL database with a provider outside Render, then create a dedicated application user with permission to run the existing Flyway migrations and perform normal application reads and writes. The service connects using a JDBC URL such as `jdbc:mysql://HOST:PORT/DATABASE`; apply the database provider's TLS and network access instructions, and do not put credentials in the URL or Git.

Render's [MySQL deployment guide](https://render.com/docs/deploy-mysql) describes running a MySQL Docker container as a private service with persistent storage. That is a database you operate, not a fully managed database product; you are responsible for its configuration, maintenance, and database-aware backups. This setup uses an external managed MySQL provider instead.

### Create the Render service

1. Push the e-commerce repository to GitHub and confirm the **Build and Test** workflow passes on the branch you plan to deploy.
2. In Render, create a **Blueprint** from that GitHub repository. The `render.yaml` is at the repository root and defines the Dockerfile, the `/products` HTTP health check, and deployment after GitHub checks pass.
3. Enter the prompted values for the service environment variables. The Blueprint sets `SPRING_PROFILES_ACTIVE=prod`; provide:

   | Variable | Value |
   | --- | --- |
   | `SPRING_DATASOURCE_URL` | The provider's MySQL JDBC URL, for example `jdbc:mysql://HOST:PORT/DATABASE` |
   | `SPRING_DATASOURCE_USERNAME` | The dedicated database user |
   | `SPRING_DATASOURCE_PASSWORD` | That user's password |
   | `JWT_SECRET` | A unique secret of at least 32 bytes; generate one with `openssl rand -base64 32` |
   | `PAYSTACK_SECRET` | The Paystack test secret for testing, or the live secret only when ready for live payments |
   | `METRICS_SERVICE_TOKEN` | A shared secret of at least 32 bytes; use the same value in the collector when connecting it later |
   | `OTEL_EXPORTER_OTLP_TRACES_HEADERS` | Secret header value: `dd-api-key=YOUR_DATADOG_API_KEY,compute_stats=true` |

   `OPENROUTER_KEY` is optional and is only needed for the support feature; add it in the Render service settings if you use that feature. Leave `METRICS_COLLECTOR_URL` unset for now: production defaults it to blank, so events are not sent to localhost or a collector that has not been deployed. The Datadog API key in the OTLP header is server-side only; never place it in the storefront or source code. The separate `Metricscollector` service continues to own its own key configuration for Logs forwarding.

4. Choose a Render service plan and review its current pricing before confirming. The Blueprint does not pin a plan.

### Verify the first deployment

- Check the Render deploy logs for a successful database connection, completed Flyway migrations, and a healthy service.
- Open the service's public URL to confirm the storefront loads, then request `GET https://YOUR-SERVICE.onrender.com/products`; it should return HTTP `200` after the database is connected. An empty array is expected until products are added; use the **Add demo products** SQL below if needed.
- Keep `METRICS_COLLECTOR_URL` unset until the collector is separately deployed and reachable. Use Paystack test credentials for test transactions; live payment behavior requires valid live credentials and a correctly configured webhook.

## Datadog Synthetic API test

Use one read-only HTTP API test to check that the public product catalog is reachable and returns usable JSON. The current target URL is `https://e-commerce-store-t74g.onrender.com/products`; confirm the public hostname in the Render dashboard before creating the test. This check does not need authentication, request headers, or a request body, and it does not change store data.

1. Before running or scheduling anything, review the Synthetic Monitoring usage and billing details for your Datadog organization and the current [Datadog pricing information](https://www.datadoghq.com/pricing/). Check included usage, current consumption, and the estimated monthly runs for both planned tests; do not assume manual or scheduled Synthetic runs are free.
2. In Datadog, open **Digital Experience → Synthetic Monitoring**, create a new **API test**, and choose **HTTP**. Name it something recognizable, such as `Morrow - public product catalog`; set the method to `GET` and the URL to the target above. Leave authentication, headers, and body empty.
3. Use **Test URL** (or the equivalent manual-run control in the current UI) first. Add these assertions:
   - **Status code** is `200`.
   - **Header** `Content-Type` contains `application/json`.
   - **Body / JSON Schema** validates the response against this schema (choose JSON Schema Draft 7 if the editor asks). It requires a non-empty array of products with the stable fields exposed by `ProductDto`, without depending on a particular product name:

   ```json
   {
     "type": "array",
     "minItems": 1,
     "items": {
       "type": "object",
       "required": ["id", "name", "price"],
       "properties": {
         "id": { "type": "integer" },
         "name": { "type": "string", "minLength": 1 },
         "price": { "type": "number" }
       }
     }
   }
   ```

4. Select exactly **one Datadog-managed location**. Run manually and inspect the response and each assertion before enabling a recurring schedule. If you choose to schedule it after reviewing your account's costs and usage, use the least frequent interval available that still meets your needs and keep the single location; each additional run and location can increase usage.
5. To verify a fresh result, open the test's results/history and confirm a recent timestamp, **Passed** status, the selected location, and the three expected assertions. Do not describe the check as passing until your own manual run shows that result.

The Render free web service may sleep when idle. Its first request after a quiet period can be slow or time out while the service wakes; that one cold-start result is not by itself proof of a persistent outage. Open the storefront to wake it, wait for it to respond, and run the API test manually again. Repeated failures after the service is warm should be investigated as real API, database, or deployment failures. An empty product list also fails the non-empty catalog assertion; add products to the same database before interpreting that result as a service outage. For current HTTP-test configuration details, see [Datadog's HTTP Testing documentation](https://docs.datadoghq.com/synthetics/api_tests/http_tests/).

## Datadog Synthetic browser smoke test

Use a short browser test to confirm the public storefront loads and the catalog is rendered. Confirm the current public hostname in Render; the home-page target is `https://e-commerce-store-t74g.onrender.com/`.

**Approved side effect:** on startup, `app.js` calls `ensureCart()`. A fresh browser context with no saved cart ID sends `POST /carts`; `CartController.createCart()` persists an empty guest cart and emits a `cart_created` activity event. You approved this limited side effect for the Synthetic browser test. The browser test must not add cart items, register/sign in, enter credentials, or trigger checkout/payment. Depending on browser storage reuse, repeated fresh runs may create additional empty cart rows and log events; factor that into your run-usage and data-retention decisions.

1. In Datadog **Digital Experience → Synthetic Monitoring**, create a **Browser test** and start recording at the storefront home-page URL. Select exactly one Datadog-managed location. If Render has been idle, wake it first with the read-only `GET https://e-commerce-store-t74g.onrender.com/products` request; that avoids an extra homepage visit just to wake the service.
2. Add or record assertions for these existing page elements, in this order:
   - Verify the Morrow home landmark is present using the header wordmark selector `header .wordmark[aria-label="Morrow home"]` (or verify the page title contains `Morrow`).
   - On `#product-grid`, assert that the `aria-busy` attribute becomes `false`. This waits for the initial catalog request and render path to finish; use a suitable step timeout.
   - Assert that at least one element matching `.product-card` is present. Do not assert on a particular product name or remote product image; neither is needed to verify that catalog cards rendered.
3. Keep the journey to navigation and these assertions. Do not click the account, cart, add-to-bag, checkout, or payment controls. Save the test and run it manually first; inspect the result, screenshot, and assertions.
4. Review Datadog's current [Synthetic Monitoring pricing](https://www.datadoghq.com/pricing/) and your organization's usage before enabling a schedule. Keep the one location and choose the least frequent schedule that meets your needs; browser-test run usage depends on executions, locations, and the number of steps. A manual run may also count toward usage.
5. Verify a fresh result in the test's results/history: it should show a recent timestamp, **Passed** status, the selected location, and the Morrow/catalog assertions. No passing result or screenshot is claimed by this repository guide; capture your own result after it passes.

The home page may load while catalog data is still being fetched, so checking only the page title is insufficient. The `aria-busy` state is set to `false` whether the catalog request succeeds or fails; the separate `.product-card` assertion is what distinguishes a rendered catalog from an empty or error state. Product images use external URLs and are lazy-loaded, so image availability is not part of this smoke test. See [Datadog's browser-test step documentation](https://docs.datadoghq.com/synthetics/browser_tests/test_steps/) for the current assertion controls.

### Troubleshooting Synthetic test results

- **API test returns `200` with `[]`, or the browser shows the empty-catalog message:** the endpoint is reachable, but the database has no products. Add products to the same remote database used by the Render service, then rerun the tests.
- **API test cannot connect or returns a server error:** first verify the URL and host in Render. If the service is warm and the failure continues, inspect Render deploy logs for startup, MySQL connectivity, Flyway, or application errors; do not treat an isolated cold-start timeout as a confirmed outage.
- **The browser page or Morrow landmark does not load:** confirm the home-page URL is the storefront service (not the collector), then inspect the browser test's failed step and current Render deployment/health status.
- **`aria-busy` never becomes `false`:** the page did not complete its catalog load/render path. Inspect the browser test's network/request results for `GET /products`, then check the Render logs and database connectivity.
- **`aria-busy` is `false` but `.product-card` is absent:** check `GET /products` directly. An empty JSON array means catalog data is missing; a non-empty response with no cards points to a frontend rendering issue.
- **A run is slow or usage is higher than expected:** free Render can sleep and cold-start; wake it with `GET /products` and rerun manually. In Datadog, review current plan/usage and the test's frequency, selected locations, retries, and browser steps before scheduling or repeating runs. Also watch for the approved empty guest-cart rows and `cart_created` logs that fresh browser contexts may produce.

### Add demo products

The repository has no seed catalog or customer-facing product-admin screen. After the first startup has run the migrations, add a category and sample products in MySQL:

```sql
USE ecommerce;
INSERT INTO categories (name) VALUES ('Home');
SET @home_category_id = LAST_INSERT_ID();
INSERT INTO products (name, price, category_id, image_url) VALUES
    ('Sculpted ceramic mug', 24.50, @home_category_id, 'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=82'),
    ('Oak desk tray', 42.00, @home_category_id, 'https://images.unsplash.com/photo-1503602642458-232111445657?auto=format&fit=crop&w=900&q=82'),
    ('Linen-bound journal', 18.00, @home_category_id, 'https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=82'),
    ('Everyday carry tote', 36.00, @home_category_id, 'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=900&q=82');
```

Refresh the storefront to see them. Each product's `image_url` is saved in MySQL and returned as `imageUrl` by the product API. The V17 migration adds this nullable column automatically on startup; existing products stay in place but have no image until you assign one. Find or provide a suitable image URL and include it when inserting a product, or update an existing row with `UPDATE products SET image_url = 'https://IMAGE-URL' WHERE id = PRODUCT_ID;`. You can also send `imageUrl` in the JSON body when creating or updating a product through the `/products` API. No JavaScript edit is needed for each product; if the URL is missing or unavailable, the storefront shows a placeholder.

## Storefront flow

- Browse and search products, filter by their category, and add/remove items or change quantities in the bag.
- Create an account or sign in; checkout requires an authenticated user.
- Checkout creates an order and redirects to Paystack. Use Paystack test credentials for local testing; a successful payment status is set by the signed Paystack webhook.
- The access token is kept in `sessionStorage`; the refresh token is an HTTP-only cookie. The cart ID is kept in `localStorage` so a guest cart survives a page refresh.

## Datadog APM traces

The container includes the pinned OpenTelemetry Java agent and sends backend traces directly to Datadog over HTTPS. The Render Blueprint enables only OTLP trace export; its Logs and Metrics exporters are disabled. This APM path is separate from the e-commerce activity events sent to `Metricscollector` and does not configure Browser RUM, Render service-health monitoring, or custom business metrics.

The Render Blueprint uses the US1 endpoint by default: `https://otlp.datadoghq.com/v1/traces`. Confirm the site shown in your Datadog organization and change `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` in the Render service if it is different. Common alternatives are `https://otlp.us3.datadoghq.com/v1/traces` (US3), `https://otlp.us5.datadoghq.com/v1/traces` (US5), `https://otlp.datadoghq.eu/v1/traces` (EU1), and `https://otlp.ap1.datadoghq.com/v1/traces` (AP1). See [Datadog's OTLP traces intake documentation](https://docs.datadoghq.com/opentelemetry/setup/otlp_ingest/traces/) for current site endpoints.

In Render, set the secret `OTEL_EXPORTER_OTLP_TRACES_HEADERS` to `dd-api-key=YOUR_DATADOG_API_KEY,compute_stats=true`. Use a Datadog API key (not an application key); do not add quotes or put the value in Git. Other trace settings are `OTEL_EXPORTER_OTLP_TRACES_PROTOCOL=http/protobuf`, `OTEL_TRACES_EXPORTER=otlp`, `OTEL_METRICS_EXPORTER=none`, `OTEL_LOGS_EXPORTER=none`, `OTEL_SERVICE_NAME=morrow-store`, and `OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=production,service.version=1.0.0` (these are declared in `render.yaml`). SQL query-value sanitization is explicitly enabled, and HTTP header/body capture is left disabled. Save the environment settings and redeploy.

To verify, after deployment request `GET https://YOUR-SERVICE.onrender.com/products` a few times. In Datadog, open **APM → Services**, select `morrow-store` and `env:production`, then open a fresh trace for the `/products` request. The first trace may take a few minutes to appear. Review the span attributes and confirm they contain no credentials, request/response bodies, or payment details. The Java agent does not capture HTTP headers or bodies by default; do not enable header/body capture for this project. APM traces help investigate request behavior and latency; they do not prevent failures on their own.

If the service starts but traces do not arrive, check that the endpoint matches your Datadog site and that the secret contains the exact `dd-api-key=...` header format. A `403` commonly indicates a site/key mismatch. Check Render logs for exporter errors, and generate a new request after correcting settings; changing the key does not backfill old traces.

## Activity logs and Datadog

After successful account, cart, checkout, and payment actions, the backend can send compact events to `METRICS_COLLECTOR_URL`. In the `dev` profile it defaults to `http://localhost:8080/api/metrics`; in production it defaults to blank until explicitly configured. The call is asynchronous and best-effort: a collector outage does not fail a shopping action. Events avoid customer email, password, and payment details. The collector stores them in its MySQL `metrics_logs` table and forwards new events to Datadog Logs when its `DATADOG_API_KEY` is configured.

The collector protects all `/api/metrics` endpoints with the shared `X-Service-Token` header. Configure `METRICS_SERVICE_TOKEN` to the same strong secret in both Render services, and set the storefront's `METRICS_COLLECTOR_URL` to the collector's HTTPS `/api/metrics` endpoint. Generate a value with `openssl rand -base64 32`; keep it only in service environment settings, never in the browser or Git. `METRICS_SERVICE_TOKEN` is included in `.env.example` for local setup.

Example event types include `user_registered`, `cart_item_added`, `checkout_payment_initiated`, and `payment_succeeded`. Check them at `GET http://localhost:8080/api/metrics` with the `X-Service-Token` header set to `METRICS_SERVICE_TOKEN`, or in Datadog Logs Explorer. If a collector URL is configured but the collector is unreachable, the store still works and logs a forwarding warning; with the production URL unset, forwarding is simply disabled.

## Configuration

`.env.example` lists local settings. For Render, configure secrets in the service environment rather than committing `.env` or adding credentials to `render.yaml`:

- `SPRING_PROFILES_ACTIVE=prod` selects the production profile; the Render Blueprint sets this value.
- `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` connect to the external managed MySQL database.
- `JWT_SECRET` must be a unique, securely generated secret of at least 32 bytes.
- `PAYSTACK_SECRET` is needed for payments; use a test key until live payments are intentionally enabled.
- `OPENROUTER_KEY` is optional and only needed for the support endpoint.
- Leave `METRICS_COLLECTOR_URL` unset until the separate collector is deployed and configured.
- Set `METRICS_SERVICE_TOKEN` to the same secret used by the collector when enabling activity forwarding.
- `OTEL_EXPORTER_OTLP_TRACES_HEADERS` contains the Datadog API key for backend APM trace intake and must remain a Render secret; the trace endpoint and service metadata are declared in `render.yaml`.

To run the product-response regression test:

```bash
./mvnw -Dtest=ProductMapperTest test
```
