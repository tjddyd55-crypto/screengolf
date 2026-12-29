This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Store SMS

매장 문자 발송은 `STORE_SMS_PROVIDER`로 경로를 고릅니다.

- `aligo`: Railway에서 알리고 API(`https://apis.aligo.in/send/`)를 직접 호출합니다. 별칭으로 `aligo-direct`, `direct-aligo`도 허용하며 대소문자는 구분하지 않습니다.
- `ec2-aligo`: 기존 EC2 중계 게이트웨이(`${STORE_SMS_GATEWAY_URL}/send`)를 사용합니다. 기본값입니다. 별칭으로 `gateway`, `ec2`도 허용합니다.

직접 알리고 실발송에 필요한 환경변수:

- `STORE_SMS_PROVIDER=aligo`
- `STORE_SMS_ALIGO_API_KEY`
- `STORE_SMS_ALIGO_USER_ID`
- `STORE_SMS_SENDER`
- `STORE_SMS_ENABLED=true`
- `STORE_SMS_DRY_RUN=false`

직접 알리고 모드에서는 `STORE_SMS_GATEWAY_URL`, `STORE_SMS_GATEWAY_TOKEN`이 없어도 됩니다. 알리고 관리자에 Railway Static Outbound IP를 등록해야 합니다. `STORE_SMS_DRY_RUN=true`이거나 `STORE_SMS_ENABLED=false`이면 실제 문자를 보내지 않습니다.
