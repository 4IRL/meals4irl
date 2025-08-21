# syntax=docker/dockerfile:1
FROM python:3.13-slim
RUN apt-get update && apt-get upgrade -y && apt-get clean && rm -rf /var/lib/apt/lists/*
LABEL org.opencontainers.image.source="https://github.com/4IRL/meals4irl"

# Some environment variable handling
ENV FLASK_APP=run
ENV PYTHONUNBEFFERED=1
ENV PIP_DISABLE_PIP_VERSION_CHECK=1
ENV PIP_NO_CACHE_DIR=1
ENV LOG_DIR=/app/volume/logs

# Use code as working directory
WORKDIR /code/m4i

# Create non-root user, update packages, clean up, change ownership to newly created user
RUN set -ex \
	&& addgroup --system --gid 1001 u4i-host-group \
	&& adduser --system --uid 1001 --gid 1001 --no-create-home u4i-host \
	&& apt-get update \
	&& apt-get -y install libpq-dev gcc \
	&& apt-get upgrade -y \
	&& apt-get autoremove -y \
	&& apt-get clean -y \
	&& rm -rf /var/lib/apt/lists/* \
	&& mkdir -p /app/volume/logs \
	&& chmod -R 775 /app/volume/logs \
	&& chown -R u4i-host:u4i-host-group /app/volume/logs

# Copy over required files
COPY docker/startup-flask.sh ./
COPY ../requirements/requirements.txt /code/requirements.txt
COPY run.py ./
COPY src/ ./src/
COPY migrations/ ./migrations/

# Install production level requirements
RUN pip install --no-cache-dir --upgrade -r /code/requirements.txt

# Create a non-root user
USER m4i-host

# Expose a port to access the container
# EXPOSE 5000
CMD ["fastapi", "run", "app/main.py", "--port", "80"]