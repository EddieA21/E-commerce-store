FROM eclipse-temurin:21-jdk AS build

ARG OTEL_JAVA_AGENT_VERSION=2.34.0

WORKDIR /workspace
COPY . .
RUN chmod +x mvnw && ./mvnw -B -DskipTests package \
    && cp target/ecommerce-*.jar app.jar \
    && ./mvnw -B org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy \
        -Dartifact=io.opentelemetry.javaagent:opentelemetry-javaagent:${OTEL_JAVA_AGENT_VERSION} \
        -DoutputDirectory=/workspace \
        -Dmdep.stripVersion=true

FROM eclipse-temurin:21-jre

WORKDIR /app
COPY --from=build /workspace/app.jar app.jar
COPY --from=build /workspace/opentelemetry-javaagent.jar opentelemetry-javaagent.jar

ENV OTEL_SERVICE_NAME=morrow-store \
    OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=production,service.version=1.0.0 \
    OTEL_TRACES_EXPORTER=none \
    OTEL_INSTRUMENTATION_COMMON_DB_QUERY_SANITIZATION_ENABLED=true

ENTRYPOINT ["java", "-javaagent:/app/opentelemetry-javaagent.jar", "-jar", "/app/app.jar"]