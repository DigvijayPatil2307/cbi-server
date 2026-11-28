import { HttpException, Injectable } from '@nestjs/common';

@Injectable()
export class AuthAttempts {
  private readonly windows = new Map<string, { count: number; expires: number }>();

  check(key: string, limit: number, duration: number) {
    const now = Date.now();
    for (const [entryKey, window] of this.windows) {
      if (window.expires <= now) this.windows.delete(entryKey);
    }
    const window = this.windows.get(key) ?? { count: 0, expires: now + duration };
    if (window.count >= limit || (!this.windows.has(key) && this.windows.size >= 5000)) {
      throw new HttpException('Too many attempts. Try again later.', 429);
    }
    window.count++;
    this.windows.set(key, window);
  }
}
