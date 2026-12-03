export class Diagnostic extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const errors = {
  ENOENT: ['NOT_FOUND', 'File or directory no longer exists.', 404],
  ENOTDIR: ['NOT_DIRECTORY', 'Not an accessible project directory.', 400],
  ELOOP: ['UNSAFE_PATH', 'Symbolic links cannot be opened.', 403],
  EACCES: ['PERMISSION_DENIED', 'Permission denied.', 403],
  EPERM: ['PERMISSION_DENIED', 'Operation not permitted.', 403],
  EROFS: ['READ_ONLY', 'The filesystem is read-only.', 403],
  ENOSPC: ['NO_SPACE', 'The filesystem has no space left.', 507],
  EDQUOT: ['NO_SPACE', 'The filesystem quota is exhausted.', 507]
};

export function diagnostic(error) {
  if (error instanceof Diagnostic) return error;
  // OS error messages may contain absolute paths. Only expose project-relative context.
  return new Diagnostic(...(errors[error.code] ?? ['IO_ERROR', 'File operation failed.', 500]));
}
