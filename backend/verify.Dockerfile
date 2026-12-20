FROM maven:3.9-eclipse-temurin-21
WORKDIR /workspace
COPY . .
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp verify
