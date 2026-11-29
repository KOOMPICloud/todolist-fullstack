import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, userId } from '@/lib/auth-server';
import { isFileOf } from '@/lib/storage';

export const runtime = 'nodejs';

// GET /api/todos - Get all todos for the current user
export async function GET(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = await getDb();
  if (!db) {
    return NextResponse.json({ error: 'Database not initialized' }, { status: 503 });
  }

  const result = await db.execute({
    sql: 'SELECT * FROM todos WHERE user_id = ? ORDER BY created_at DESC',
    args: [userId(user)],
  });

  return NextResponse.json({ todos: result.rows });
}

// POST /api/todos - Create a new todo
export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { title, imageUrl } = await request.json();

    if (!title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }

    // An image is a file key the browser sends: only one in this person's own
    // folder is kept (deleting the todo later deletes that file).
    const uid = userId(user);
    if (imageUrl && !isFileOf(imageUrl, [uid])) {
      return NextResponse.json({ error: 'That image is not one you uploaded' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database not initialized' }, { status: 503 });
    }

    // RETURNING * gives back the saved row in the same trip: no SELECT after it.
    const result = await db.execute({
      sql: 'INSERT INTO todos (id, user_id, title, image_url) VALUES (?, ?, ?, ?) RETURNING *',
      args: [crypto.randomUUID(), uid, title, imageUrl || null],
    });

    return NextResponse.json({ todo: result.rows[0] }, { status: 201 });
  } catch (error) {
    console.error('Create todo error:', error);
    return NextResponse.json({ error: 'Failed to create todo' }, { status: 500 });
  }
}
