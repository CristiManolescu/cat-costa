FROM rust:1.99-slim-trixie AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
# the dependencies alone first, so changes in src/ build quickly
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release --locked && rm -r src
COPY src src
RUN touch src/main.rs && cargo build --release --locked

FROM debian:trixie-slim
COPY --from=build /app/target/release/crawler /usr/local/bin/
# compose.yaml mounts the folders it writes to here, at the same paths as in the repository
WORKDIR /repo
ENTRYPOINT ["crawler"]
