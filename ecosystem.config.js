module.exports = {
  apps: [
    {
      name: "whatsapp-web",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3999", 
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      // The AI agent's reply model (~0.5 GB, 8-bit) runs inside this process.
      max_memory_restart: "2G",
      env: { NODE_ENV: "production" }
    },
    {
      name: "main-worker",
      cwd: __dirname,
      script: "npx",
      args: "tsx workers/mainWorker.ts",
      // Time to finish the messages being sent before a restart
      kill_timeout: 35000,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" }
    },
    {
      name: "stats-worker",
      cwd: __dirname,
      script: "npx",
      args: "tsx workers/statsWorker.ts",
      kill_timeout: 30000,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" }
    },
    {
      name: "sheet-worker",
      cwd: __dirname,
      script: "npx",
      args: "tsx workers/sheetWorker.ts",
      kill_timeout: 30000,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" }
    },
    {
      name: "message-worker",
      cwd: __dirname,
      script: "npx",
      args: "tsx workers/messageWorker.ts",
      kill_timeout: 30000,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" }
    },
    {
      name: "social-worker",
      cwd: __dirname,
      script: "npx",
      args: "tsx workers/socialWorker.ts",
      kill_timeout: 30000,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" }
    },
    {
      name: "utility-worker",
      cwd: __dirname,
      script: "npx",
      args: "tsx workers/utilityWorker.ts",
      kill_timeout: 30000,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" }
    }
  ]
};
