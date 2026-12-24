import axios, { AxiosError, AxiosInstance, AxiosResponse } from "axios";
import { toCijeneApiError } from "@/lib/cijene-api/errors";
import { serverEnv } from "@/lib/server-env";

const CIJENE_API_URL = serverEnv.CIJENE_API_URL;
const CIJENE_API_TOKEN = serverEnv.CIJENE_API_TOKEN;

const logger = {
  info: (message: string, data?: unknown) => {
    console.log(`[Cijene API] ${message}`, data || "");
  },
  error: (message: string, error?: unknown) => {
    console.error(`[Cijene API Error] ${message}`, error || "");
  },
  warn: (message: string, data?: unknown) => {
    console.warn(`[Cijene API Warning] ${message}`, data || "");
  },
};

function createCijeneClient(): AxiosInstance {
  const client = axios.create({
    baseURL: `${CIJENE_API_URL}/v1`,
    timeout: 30_000,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "PingAI-App/1.0",
    },
  });

  client.interceptors.request.use((config) => {
    if (CIJENE_API_TOKEN && config.headers) {
      config.headers.Authorization = `Bearer ${CIJENE_API_TOKEN}`;
    }

    if (process.env.NODE_ENV === "development") {
      logger.info(
        `${config.method?.toUpperCase()} ${config.url}`,
        config.params || config.data,
      );
    }

    return config;
  });

  client.interceptors.response.use(
    (response: AxiosResponse) => {
      if (process.env.NODE_ENV === "development") {
        logger.info(
          `${response.status} ${response.config.method?.toUpperCase()} ${
            response.config.url
          }`,
        );
      }

      return response;
    },
    (error: AxiosError) => {
      const apiError = toCijeneApiError(error);

      logger.error(
        `${apiError.status} ${error.config?.method?.toUpperCase()} ${
          error.config?.url
        }`,
        apiError.message,
      );

      throw apiError;
    },
  );

  return client;
}

export const cijeneApiV1Client = createCijeneClient();

function validateCijeneConfig(): void {
  if (!CIJENE_API_URL) {
    throw new Error("CIJENE_API_URL environment variable is required");
  }

  if (!CIJENE_API_TOKEN) {
    logger.warn("CIJENE_API_TOKEN not set - some endpoints may fail");
  }

  logger.info("Cijene API configuration", {
    url: CIJENE_API_URL,
    hasToken: !!CIJENE_API_TOKEN,
    environment: process.env.NODE_ENV,
  });
}

if (process.env.NODE_ENV !== "test") {
  validateCijeneConfig();
}
