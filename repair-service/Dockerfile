FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive APPIMAGE_EXTRACT_AND_RUN=1 QT_QPA_PLATFORM=offscreen
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl python3 python3-pip python3-venv libopengl0 libegl1 libwayland-server0 libmspack0 libsecret-1-0 libwebkit2gtk-4.1-0 libgstreamer1.0-0 gstreamer1.0-plugins-base libsoup-3.0-0 libgtk-3-0 libgl1 libglu1-mesa libxkbcommon0 libxkbcommon-x11-0 libx11-xcb1 libxcb-xinerama0 libxcb-xinput0 libxcb-xkb1 libxcb-keysyms1 libxcb-cursor0 libxcb-icccm4 libxcb-image0 libxcb-render-util0 libsm6 libice6 libnss3 libnspr4 libxrender1 libxi6 libxrandr2 libxfixes3 libxcomposite1 libxcursor1 libxdamage1 libxext6 libx11-6 libfontconfig1 libfreetype6 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/orca
RUN curl -fL --retry 3 -o OrcaSlicer.AppImage https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.4/OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.5.4.AppImage \
 && echo "aea86c5739040cec064a9e39b60ed3ac2eaa9e8955d2f5a72a2dc021cb91f594  OrcaSlicer.AppImage" | sha256sum -c - \
 && chmod +x OrcaSlicer.AppImage && ./OrcaSlicer.AppImage --appimage-extract >/dev/null \
 && chmod -R 755 squashfs-root && chmod +x squashfs-root/AppRun && rm OrcaSlicer.AppImage
ENV ORCA_BIN=/opt/orca/squashfs-root/AppRun
WORKDIR /app
COPY requirements.txt .
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r requirements.txt
ENV PATH="/opt/venv/bin:$PATH" PORT=10000
COPY main.py .
RUN useradd --create-home --uid 10001 appuser && mkdir -p /tmp/orca-jobs && chown -R appuser:appuser /tmp/orca-jobs /app
USER appuser
EXPOSE 10000
CMD ["sh","-c","uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
