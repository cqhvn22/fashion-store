FROM maven:3.9-eclipse-temurin-21
WORKDIR /workspace
COPY . .
RUN --mount=type=cache,id=fashionhub-maven-v1,target=/root/.m2,sharing=locked mvn -B -ntp verify
