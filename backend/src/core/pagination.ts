import { Request } from 'express';

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
  search?: string;
  startDate?: Date;
  endDate?: Date;
}

export function parsePagination(req: Request, defaultPageSize = 25, maxPageSize = 100): PaginationParams {
  const rawPage = parseInt(String(req.query.page || '1'), 10);
  const rawSize = parseInt(String(req.query.pageSize || req.query.limit || String(defaultPageSize)), 10);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const pageSize = Number.isFinite(rawSize)
    ? Math.min(Math.max(rawSize, 1), maxPageSize)
    : defaultPageSize;

  const search = req.query.search ? String(req.query.search).trim() : undefined;
  const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
  const endDate = req.query.endDate ? new Date(String(req.query.endDate)) : undefined;

  if (endDate && !Number.isNaN(endDate.getTime())) {
    endDate.setUTCHours(23, 59, 59, 999);
  }

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
    search: search || undefined,
    startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : undefined,
    endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : undefined
  };
}
