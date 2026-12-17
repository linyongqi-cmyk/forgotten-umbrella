// Google 授权（投稿箱 / CLI 导入共用）。
//
// 优先使用「服务账号（Service Account）」长期密钥：
//   scripts/google-service-account.json
//   —— 不会 7 天过期、无需反复弹浏览器登录；只要把回答表格和 Drive 照片文件夹
//      以「查看者（只读）」权限共享给密钥里的 client_email 即可永久使用。
//
// 若未放服务账号密钥，则自动回退到原有的 OAuth 桌面客户端方式：
//   scripts/google-credentials.json + scripts/.google-token.json。
//
// 这里只申请「只读」权限：读表格、读云端硬盘文件。脚本永远不会改/删你的
// Google 里的任何东西。

import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { google } from "googleapis";

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVICE_ACCOUNT_PATH = path.join(here, "google-service-account.json");
const CREDENTIALS_PATH = path.join(here, "google-credentials.json");
const TOKEN_PATH = path.join(here, ".google-token.json");

// 只读权限：读表格 + 读 Drive 文件（下载投稿照片）。
const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
];

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function readInstalledCreds(json) {
  // 桌面应用密钥的字段在 installed（有的旧版在 web）里。
  const block = json.installed || json.web;
  if (!block) {
    throw new Error(
      "google-credentials.json 格式不对：找不到 installed/web 字段。请确认下载的是「桌面应用」类型的 OAuth 客户端。",
    );
  }
  return {
    clientId: block.client_id,
    clientSecret: block.client_secret,
  };
}

// 起一个临时本地网页服务器接住 Google 授权后的跳转，拿到 code。
function waitForAuthCode(oAuth2Client, redirectPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://127.0.0.1:${redirectPort}`);
        const code = url.searchParams.get("code");
        const err = url.searchParams.get("error");
        if (err) {
          res.end("授权被拒绝，可以关掉这个页面回到终端。");
          server.close();
          reject(new Error(`Google 返回错误：${err}`));
          return;
        }
        if (!code) {
          // 忽略 favicon 之类的杂请求。
          res.statusCode = 404;
          res.end("");
          return;
        }
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(
          "<h2>授权成功 ✅</h2><p>可以关掉这个页面，回到终端，脚本会继续。</p>",
        );
        server.close();
        resolve(code);
      } catch (e) {
        server.close();
        reject(e);
      }
    });
    server.on("error", reject);
    server.listen(redirectPort, "127.0.0.1");
  });
}

async function runConsentFlow(clientId, clientSecret) {
  // 桌面应用允许用 127.0.0.1 回环地址做跳转（任意端口）。
  const redirectPort = 4179;
  const redirectUri = `http://127.0.0.1:${redirectPort}`;
  const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: "offline", // 拿 refresh_token，避免以后频繁重新登录
    prompt: "consent",
    scope: SCOPES,
  });

  console.log("\n请在浏览器里打开下面这个网址，用你的 Google 账号点「同意」：\n");
  console.log(authUrl + "\n");
  console.log("（如果浏览器没自动打开，就手动复制上面这行网址。等你点完，脚本会自己继续。）\n");

  // 尽力自动打开浏览器（Mac 上是 open）；失败也没关系，用户手动开。
  try {
    const { execFile } = await import("node:child_process");
    execFile("open", [authUrl]);
  } catch {
    /* 自动打开失败就靠手动 */
  }

  const code = await waitForAuthCode(oAuth2Client, redirectPort);
  const { tokens } = await oAuth2Client.getToken(code);
  oAuth2Client.setCredentials(tokens);
  await fs.writeFile(TOKEN_PATH, JSON.stringify(tokens, null, 2), "utf8");
  console.log("已保存登录令牌到 scripts/.google-token.json，下次不用再登录。\n");
  return oAuth2Client;
}

// 读取服务账号邮箱（存在且格式正确时返回 client_email，否则返回空串）。
export async function getServiceAccountEmail() {
  if (!(await pathExists(SERVICE_ACCOUNT_PATH))) {
    return "";
  }
  try {
    const raw = JSON.parse(await fs.readFile(SERVICE_ACCOUNT_PATH, "utf8"));
    return raw?.type === "service_account" && typeof raw.client_email === "string" ? raw.client_email.trim() : "";
  } catch {
    return "";
  }
}

async function getServiceAccountClient() {
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(SERVICE_ACCOUNT_PATH, "utf8"));
  } catch {
    throw new Error("scripts/google-service-account.json 不是合法的 JSON 文件，请重新从 Google Cloud 下载服务账号密钥。");
  }
  if (raw?.type !== "service_account" || !raw.client_email || !raw.private_key) {
    throw new Error(
      "scripts/google-service-account.json 不是服务账号密钥（缺少 service_account / client_email / private_key 字段）。请确认在 Google Cloud 的「服务账号 → 密钥 → 添加密钥 → JSON」处下载。",
    );
  }
  const auth = new google.auth.GoogleAuth({
    keyFile: SERVICE_ACCOUNT_PATH,
    scopes: SCOPES,
  });
  return auth.getClient();
}

// 对外主函数：返回一个已授权、可直接用的 Google 认证客户端（优先服务账号，其次 OAuth）。
export async function getAuthorizedClient() {
  if (await pathExists(SERVICE_ACCOUNT_PATH)) {
    return getServiceAccountClient();
  }

  if (!(await pathExists(CREDENTIALS_PATH))) {
    throw new Error(
      "缺少 scripts/google-service-account.json（推荐，永久有效）或 scripts/google-credentials.json。请按「docs/投稿导入-使用说明.md」从 Google Cloud 下载密钥放进 scripts/ 文件夹。",
    );
  }
  const creds = readInstalledCreds(JSON.parse(await fs.readFile(CREDENTIALS_PATH, "utf8")));

  // 已有令牌就直接用。
  if (await pathExists(TOKEN_PATH)) {
    const redirectUri = "http://127.0.0.1:4179";
    const oAuth2Client = new google.auth.OAuth2(creds.clientId, creds.clientSecret, redirectUri);
    let latestTokens = JSON.parse(await fs.readFile(TOKEN_PATH, "utf8"));
    oAuth2Client.setCredentials(latestTokens);
    // token 过期时 googleapis 会用 refresh_token 自动续；顺手把新 token 存回。
    oAuth2Client.on("tokens", async (t) => {
      try {
        latestTokens = { ...latestTokens, ...t };
        await fs.writeFile(TOKEN_PATH, JSON.stringify(latestTokens, null, 2), "utf8");
      } catch {
        /* 存不回也不影响本次运行 */
      }
    });
    return oAuth2Client;
  }

  // 第一次：走同意流程。
  return runConsentFlow(creds.clientId, creds.clientSecret);
}

// 允许单独跑 `npm run submissions:auth` 验证当前授权是否真正可用。
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (async () => {
    const email = await getServiceAccountEmail();
    const client = await getAuthorizedClient();
    await client.getAccessToken();
    if (email) {
      console.log(`永久服务账号授权 OK ✅\n服务账号邮箱：${email}\n（确认已把表单回答表格与照片文件夹只读共享给这个邮箱即可永久使用）`);
    } else {
      console.log("OAuth 授权 OK ✅");
    }
  })().catch((e) => {
    console.error("授权失败：", e.message);
    process.exit(1);
  });
}
