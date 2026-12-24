FROM maven:3.9-eclipse-temurin-21-alpine AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -q -B -Dmaven.artifact.threads=2 -Daether.connector.basic.threads=2 -Daether.connector.http.retryHandler.count=5 dependency:go-offline
COPY src ./src
RUN mvn -q -B package -DskipTests

FROM eclipse-temurin:21-jre-alpine AS layers
WORKDIR /work
COPY --from=build /src/target/shopos-backend.jar app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --destination extracted

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S shopos && adduser -S shopos -G shopos
WORKDIR /app
COPY --from=layers /work/extracted/dependencies/ ./
COPY --from=layers /work/extracted/spring-boot-loader/ ./
COPY --from=layers /work/extracted/snapshot-dependencies/ ./
COPY --from=layers /work/extracted/application/ ./
USER shopos
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
