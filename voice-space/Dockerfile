FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates zstd libsndfile1 build-essential && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://ollama.com/install.sh | sh
RUN useradd -m -u 1000 user
ENV HOME=/home/user HF_HOME=/home/user/hf OLLAMA_MODELS=/home/user/ollama OLLAMA_KEEP_ALIVE=-1 PYTHONUNBUFFERED=1
ENV LD_LIBRARY_PATH=/usr/local/lib/python3.11/site-packages/nvidia/cublas/lib:/usr/local/lib/python3.11/site-packages/nvidia/cudnn/lib
RUN pip install --no-cache-dir chatterbox-tts==0.1.7 faster-whisper==1.2.1 silero-vad fastapi "uvicorn[standard]" httpx
WORKDIR /home/user/app
RUN chown user:user /home/user/app
COPY --chown=user Modelfile app.py ./
RUN chown -R user:user /home/user
USER user
# Models are downloaded when the GPU starts: baking them in ran the builder out of memory.
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
