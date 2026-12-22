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

3. If you want store activity saved and forwarded to Datadog, start `Metricscollector` separately on port `8080`. Its MySQL credentials and Datadog API key belong in that project's environment, not in this storefront.

4. From this directory, start the store:

   ```bash
   ./mvnw spring-boot:run
   ```

   Open [http://localhost:8081](http://localhost:8081). The store uses port `8081` by default so the metrics collector can use `8080`; Railway's `PORT` environment variable is honored when deployed.

### Add demo products

The repository has no seed catalog or customer-facing product-admin screen. After the first startup has run the migrations, add a category and sample products in MySQL:

```sql
USE ecommerce;
INSERT INTO categories (name) VALUES ('Home');
SET @home_category_id = LAST_INSERT_ID();
INSERT INTO products (name, price, category_id) VALUES
    ('Sculpted ceramic mug', 24.50, @home_category_id),
    ('Oak desk tray', 42.00, @home_category_id),
    ('Linen-bound journal', 18.00, @home_category_id),
    ('Everyday carry tote', 36.00, @home_category_id);
```

Refresh the storefront to see them. Product images are illustrative and selected by the frontend because the current product model does not store image URLs.

## Storefront flow

- Browse and search products, filter by their category, and add/remove items or change quantities in the bag.
- Create an account or sign in; checkout requires an authenticated user.
- Checkout creates an order and redirects to Paystack. Use Paystack test credentials for local testing; a successful payment status is set by the signed Paystack webhook.
- The access token is kept in `sessionStorage`; the refresh token is an HTTP-only cookie. The cart ID is kept in `localStorage` so a guest cart survives a page refresh.

## Activity logs and Datadog

After successful account, cart, checkout, and payment actions, the backend sends compact events to `METRICS_COLLECTOR_URL` (defaults to `http://localhost:8080/api/metrics`). The call is asynchronous and best-effort: a collector outage does not fail a shopping action. Events avoid customer email, password, and payment details. The collector stores them in its MySQL `metrics_logs` table and forwards new events to Datadog Logs when its `DATADOG_API_KEY` is configured.

Example event types include `user_registered`, `cart_item_added`, `checkout_payment_initiated`, and `payment_succeeded`. Check them at `GET http://localhost:8080/api/metrics` or in Datadog Logs Explorer. If the collector is not running, the store still works; its logs will contain a warning that forwarding failed.

## Configuration

`.env.example` lists local settings. For deployment, configure secrets as service environment variables rather than committing `.env`:

- `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD`
- `JWT_SECRET` (use a securely generated secret of at least 32 bytes)
- `PAYSTACK_SECRET` (use a Paystack test key for local testing)
- `METRICS_COLLECTOR_URL` (use the private service URL in production)
- `OPENROUTER_KEY` only if you use the support endpoint

To run the product-response regression test:

```bash
./mvnw -Dtest=ProductMapperTest test
```
