import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (message = "Producto no encontrado.") => new ApiError("NOT_FOUND", message);

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) {
    const fields = [...new Set(error.issues.map((issue) => issue.path.join(".") || "cuerpo de la solicitud"))];
    const custom = error.issues.find((issue) => issue.code === "custom");
    return new ApiError("VALIDATION_ERROR", custom?.message ?? `Datos inválidos en: ${fields.join(", ")}.`);
  }
  console.error(error instanceof Error ? error.message : "Unhandled error");
  return new ApiError("REQUEST_ERROR", "No se pudo procesar la solicitud.");
}
