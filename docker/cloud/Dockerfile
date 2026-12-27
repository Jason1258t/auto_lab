FROM python:3.13-slim
COPY runner.py /opt/runner.py
USER 65532:65532
ENTRYPOINT ["python", "-I", "-B", "-u", "/opt/runner.py"]
