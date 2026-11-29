import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { deleteFileOf, isFileOf } from '@/lib/storage';
import { getUserFromRequest, userId } from '@/lib/auth-server';

export const runtime = 'nodejs';

/** The keys a person had before two sign-ins were joined into one (lib/users.ts): files uploaded then sit in those folders. */
const earlierKeys = (uid: string) => ({ sql: 'SELECT old_key FROM user_aliases WHERE user_key = ?', args: [uid] });

// PUT /api/todos/[id] - Update a todo
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUserFromRequest(request);
  const { id } = await params;

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { completed, title } = body;
    // No image is null; '' means the same.
    const imageUrl = body.imageUrl === '' ? null : body.imageUrl;

    // Only the signed-in person's own todo: every query here has AND user_id = ?.
    const uid = userId(user);

    // A new image is a file key the browser sends: only one in this person's own
    // folder is kept. Without this, anyone signed in could name someone else's
    // file here and have the app delete it when the image is next replaced.
    if (imageUrl !== undefined && imageUrl !== null && !isFileOf(imageUrl, [uid])) {
      return NextResponse.json({ error: 'That image is not one you uploaded' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database not initialized' }, { status: 503 });
    }

    // Build dynamic update query
    const updates: string[] = [];
    const values: (string | number | null)[] = [];

    if (completed !== undefined) {
      updates.push('completed = ?');
      values.push(completed ? 1 : 0);
    }

    if (title !== undefined) {
      updates.push('title = ?');
      values.push(title);
    }

    if (imageUrl !== undefined) {
      updates.push('image_url = ?');
      values.push(imageUrl);
    }

    if (updates.length === 0) {
      // Nothing to change: the todo as it is.
      const result = await db.execute({ sql: 'SELECT * FROM todos WHERE id = ? AND user_id = ?', args: [id, uid] });
      return NextResponse.json({ todo: result.rows[0] });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    // RETURNING * gives back the changed row in the same trip: no SELECT after it.
    const update = {
      sql: `UPDATE todos SET ${updates.join(', ')} WHERE id = ? AND user_id = ? RETURNING *`,
      args: [...values, id, uid],
    };

    if (imageUrl === undefined) {
      const result = await db.execute(update);
      return NextResponse.json({ todo: result.rows[0] });
    }

    // A new or no image: the image it had, the change, and the keys this person
    // had before (lib/users.ts), in one trip (one transaction, in order, so the
    // SELECT sees the old image).
    const [before, result, earlier] = await db.batch(
      [{ sql: 'SELECT image_url FROM todos WHERE id = ? AND user_id = ?', args: [id, uid] }, update, earlierKeys(uid)],
      'write'
    );
    const currentImage = before.rows[0]?.image_url as string | null | undefined;

    if (currentImage && currentImage !== imageUrl) {
      // Delete the old image now that it is replaced or removed: only a file of this person's.
      await deleteFileOf(currentImage, [uid, ...earlier.rows.map((row) => String(row.old_key))]);
    }

    return NextResponse.json({ todo: result.rows[0] });
  } catch (error) {
    console.error('Update todo error:', error);
    return NextResponse.json({ error: 'Failed to update todo' }, { status: 500 });
  }
}

// DELETE /api/todos/[id] - Delete a todo
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUserFromRequest(request);
  const { id } = await params;

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database not initialized' }, { status: 503 });
    }

    // Only the signed-in person's own todo; RETURNING gives back its image in the
    // same trip, with the keys this person had before.
    const uid = userId(user);
    const [result, earlier] = await db.batch(
      [{ sql: 'DELETE FROM todos WHERE id = ? AND user_id = ? RETURNING image_url', args: [id, uid] }, earlierKeys(uid)],
      'write'
    );
    const imageUrl = result.rows[0]?.image_url as string | null | undefined;

    if (imageUrl) {
      // Only a file of this person's is deleted.
      await deleteFileOf(imageUrl, [uid, ...earlier.rows.map((row) => String(row.old_key))]);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete todo error:', error);
    return NextResponse.json({ error: 'Failed to delete todo' }, { status: 500 });
  }
}
