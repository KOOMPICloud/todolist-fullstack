'use client';

import { login } from '@/lib/auth';
import { Button } from '@/components/ui/button';

/**
 * What someone signed out sees (DESIGN.md, Look): a page of its own, without
 * the side bar and the bars (d-public): a real picture of the place or its
 * work (or the plain feature fill), the app's name small, what it does and
 * for whom in one line, and one way in. No row of facts, never the name huge.
 */
export function Welcome() {
  return (
    <div className="d-public">
      <section className="d-welcome">
        <div className="d-welcome-art" aria-hidden="true" />
        <div className="d-welcome-body">
          <span className="d-eyebrow">Daily</span>
          <h1>Your to-dos, on your phone and your computer</h1>
          <p className="d-lead">Write down what needs doing and tick it off. Your KOOMPI ID keeps the list, the same on every device.</p>
          <Button onClick={login} size="lg">
            Sign in with KOOMPI ID
          </Button>
        </div>
      </section>
    </div>
  );
}
