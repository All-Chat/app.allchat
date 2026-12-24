"use client";

/** A password (or secret key) box with a button to show what was typed. Takes the same props as <input>. */
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordInput({ className = "", ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={show ? "text" : "password"} className={`${className} !pr-11`} />
      {/* From the bottom, so a margin above the box does not move it */}
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "View password"}
        title={show ? "Hide" : "View"}
        className="absolute bottom-0 right-1.5 flex h-[42px] w-9 items-center justify-center text-slate-400 hover:text-slate-700"
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </span>
  );
}
