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

3. If you want store activity saved and forwarded to Datadog, start `Metricscollector` separately on port `8080`. Set `METRICS_COLLECTOR_URL=http://localhost:8080/api/metrics` and set `METRICS_SERVICE_TOKEN` to the same generated secret configured in the collector. Its MySQL credentials and Datadog API key belong in that project's environment, not in this storefront.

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

   `OPENROUTER_KEY` is optional and is only needed for the support feature; add it in the Render service settings if you use that feature. Leave `METRICS_COLLECTOR_URL` unset for now: production defaults it to blank, so events are not sent to localhost or a collector that has not been deployed. Do not add a Datadog key to the storefront; that belongs in the separate collector service later.

4. Choose a Render service plan and review its current pricing before confirming. The Blueprint does not pin a plan.

### Verify the first deployment

- Check the Render deploy logs for a successful database connection, completed Flyway migrations, and a healthy service.
- Open the service's public URL to confirm the storefront loads, then request `GET https://YOUR-SERVICE.onrender.com/products`; it should return HTTP `200` after the database is connected. An empty array is expected until products are added; use the **Add demo products** SQL below if needed.
- Keep `METRICS_COLLECTOR_URL` unset until the collector is separately deployed and reachable. Use Paystack test credentials for test transactions; live payment behavior requires valid live credentials and a correctly configured webhook.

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

To run the product-response regression test:

```bash
./mvnw -Dtest=ProductMapperTest test
```
