FROM maven:3.9-eclipse-temurin-21-alpine AS build
WORKDIR /src
RUN mkdir -p /root/.m2 && printf '<settings><mirrors><mirror><id>gcs-maven-central</id><name>Google Cloud Maven Central Mirror</name><url>https://maven-central.storage-download.googleapis.com/maven2/</url><mirrorOf>central</mirrorOf></mirror></mirrors></settings>\n' > /root/.m2/settings.xml
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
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
