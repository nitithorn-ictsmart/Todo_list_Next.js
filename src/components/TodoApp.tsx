"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { TITLE_MAX } from "@/lib/validation";
import type { Todo } from "@/types/todo";

const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const btn = "rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-50";

export default function TodoApp() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");

  const load = useCallback(async () => {
    try {
      setTodos(await api.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // อัปเดตอัตโนมัติ: ดึงทุก 5 วินาที (เฉพาะตอนแท็บมองเห็น) + ดึงทันทีเมื่อกลับมาที่แท็บ
  const mutations = useRef(0); // นับการแก้ข้อมูลของเราเอง ใช้ทิ้งผลดึงที่เก่ากว่า
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current || document.visibilityState !== "visible") return;
    inFlight.current = true;
    const before = mutations.current;
    try {
      const fresh = await api.list();
      if (mutations.current === before) {
        setTodos(fresh);
        setError(null);
      }
    } catch {
      // เงียบไว้: รอบถัดไปลองใหม่ ไม่ทับข้อความ error ของผู้ใช้
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => void refresh(), 5000);
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh]);

  async function run(action: () => Promise<void>) {
    mutations.current += 1;
    setBusy(true);
    try {
      await action();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาด");
    } finally {
      mutations.current += 1;
      setBusy(false);
    }
  }

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const created = await api.create({ title, description });
      setTodos((t) => [created, ...t]);
      setTitle("");
      setDescription("");
    });
  };

  const onToggle = (todo: Todo) =>
    run(async () => {
      const updated = await api.update(todo.id, { completed: !todo.completed });
      setTodos((t) => t.map((x) => (x.id === updated.id ? updated : x)));
    });

  const onDelete = (todo: Todo) => {
    if (!window.confirm(`ลบ "${todo.title}" ?`)) return;
    void run(async () => {
      await api.remove(todo.id);
      setTodos((t) => t.filter((x) => x.id !== todo.id));
    });
  };

  const startEdit = (todo: Todo) => {
    setEditingId(todo.id);
    setEditTitle(todo.title);
    setEditDesc(todo.description);
  };

  const onSaveEdit = (id: number) =>
    run(async () => {
      const updated = await api.update(id, { title: editTitle, description: editDesc });
      setTodos((t) => t.map((x) => (x.id === updated.id ? updated : x)));
      setEditingId(null);
    });

  const doneCount = todos.filter((t) => t.completed).length;

  return (
    <div className="space-y-6">
      <form onSubmit={onCreate} className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
        <input
          className={input}
          placeholder="สิ่งที่ต้องทำ"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <textarea
          className={input}
          placeholder="รายละเอียด (ไม่บังคับ)"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
        >
          เพิ่มรายการ
        </button>
      </form>

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-center text-slate-500">กำลังโหลด...</p>
      ) : todos.length === 0 ? (
        <p className="text-center text-slate-500">ยังไม่มีรายการ</p>
      ) : (
        <>
          <p className="text-sm text-slate-500">
            เสร็จแล้ว {doneCount} / {todos.length}
          </p>
          <ul className="space-y-2">
            {todos.map((todo) => (
              <li key={todo.id} className="rounded-xl bg-white p-4 shadow-sm">
                {editingId === todo.id ? (
                  <div className="space-y-2">
                    <input
                      className={input}
                      value={editTitle}
                      maxLength={TITLE_MAX}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                    <textarea
                      className={input}
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => void onSaveEdit(todo.id)}
                        disabled={busy || !editTitle.trim()}
                        className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
                      >
                        บันทึก
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className={`${btn} bg-slate-200 hover:bg-slate-300`}
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 accent-indigo-600"
                      checked={todo.completed}
                      disabled={busy}
                      onChange={() => void onToggle(todo)}
                      aria-label="เสร็จแล้ว"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`break-words font-medium ${
                          todo.completed ? "text-slate-400 line-through" : ""
                        }`}
                      >
                        {todo.title}
                      </p>
                      {todo.description && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-500">
                          {todo.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        onClick={() => startEdit(todo)}
                        className={`${btn} text-indigo-600 hover:bg-indigo-50`}
                      >
                        แก้ไข
                      </button>
                      <button
                        onClick={() => onDelete(todo)}
                        disabled={busy}
                        className={`${btn} text-red-600 hover:bg-red-50`}
                      >
                        ลบ
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
