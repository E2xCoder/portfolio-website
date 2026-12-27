'use client';

import { useState } from 'react';
import { contactLimits } from '@/lib/content';

const empty = { name: '', email: '', message: '' };
const field =
  'mt-2 block w-full rounded-none border-0 border-b border-paper/50 bg-transparent px-0 pb-3 pt-1 text-xl transition-colors duration-200 hover:border-paper focus:border-gold focus-visible:outline-none';

export default function Contact() {
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error(`Contact form: ${response.status}`);
      setStatus('sent');
      setForm(empty);
      window.dispatchEvent(new Event('message-sent')); // the board answers with light
    } catch (error) {
      console.error(error);
      setStatus('failed');
    }
  };

  const change = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setStatus('idle');
  };

  return (
    <form onSubmit={submit} className="grid gap-7">
      <div className="grid gap-7 sm:grid-cols-2">
        <label>
          Name
          <input type="text" name="name" autoComplete="name" required maxLength={contactLimits.name} value={form.name} onChange={change} className={field} />
        </label>
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required maxLength={contactLimits.email} value={form.email} onChange={change} className={field} />
        </label>
      </div>
      <label>
        Message
        <textarea name="message" required maxLength={contactLimits.message} rows={3} value={form.message} onChange={change} className={`${field} resize-y`} />
      </label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <button type="submit" disabled={status === 'sending'} className="btn disabled:cursor-wait disabled:opacity-70">
          {status === 'sending' ? 'Sending…' : 'Send message'}
        </button>
        <p role="status" className="max-w-[44ch] flex-1 basis-56">
          {status === 'sent' && 'Your message is on its way. I will get back to you soon.'}
          {status === 'failed' && 'Your message was not sent. Please try again, or write to me on LinkedIn.'}
        </p>
      </div>
    </form>
  );
}
