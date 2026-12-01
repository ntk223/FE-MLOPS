import type { ApiError } from '../../contracts/api';

type SubmitError = Pick<ApiError, 'code' | 'message'>;

function isApiErrorLike(value: unknown): value is SubmitError {
  return typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>).code === 'string';
}

export function mapLoginError(error: unknown): string {
  if (!isApiErrorLike(error)) {
    return 'Không thể đăng nhập. Vui lòng thử lại.';
  }
  if (error.code === 'INVALID_CREDENTIALS') {
    return 'Email hoặc mật khẩu không đúng.';
  }
  if (error.code === 'TOO_MANY_ATTEMPTS') {
    return 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau.';
  }
  if (error.code === 'FORBIDDEN' || error.code === 'HTTP_403') {
    return 'Tài khoản không có quyền truy cập. Vui lòng liên hệ quản trị viên.';
  }
  if (error.code === 'NETWORK_ERROR') {
    return 'Không kết nối được máy chủ xác thực. Vui lòng kiểm tra kết nối và thử lại.';
  }
  return 'Không thể đăng nhập. Vui lòng thử lại.';
}

