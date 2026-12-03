declare module "multer" {
  import type { RequestHandler } from "express";

  export interface File {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }

  interface Storage {}

  interface Options {
    storage?: Storage;
    limits?: { fileSize?: number; files?: number };
  }

  interface Multer {
    array(field: string, maxCount?: number): RequestHandler;
    single(field: string): RequestHandler;
  }

  interface MulterFactory {
    (options?: Options): Multer;
    memoryStorage(): Storage;
    MulterError: new (code: string, field?: string) => Error & { code: string };
  }

  const multer: MulterFactory;
  export default multer;
}
