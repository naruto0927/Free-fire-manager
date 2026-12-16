FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8000
WORKDIR /app
COPY telegram_bot/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home bot
COPY telegram_bot/*.py ./
USER bot
EXPOSE 8000
CMD ["python", "main.py"]
