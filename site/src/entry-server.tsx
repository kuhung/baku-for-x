import React from 'react'
import { renderToString } from 'react-dom/server'

import App from './App'
import { FAQ, LINKS, VERSION_NUMBER } from './shared/content'

export function render(): string {
  return renderToString(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}

export function renderJsonLd(): string {
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: 'Baku for X Slop',
        alternateName: '静貘',
        applicationCategory: 'BrowserApplication',
        operatingSystem: 'Chrome, Microsoft Edge, Chromium',
        softwareVersion: VERSION_NUMBER,
        url: LINKS.site,
        installUrl: [LINKS.chrome, LINKS.edge],
        inLanguage: ['zh-CN', 'zh-TW'],
        license: `${LINKS.github}/blob/main/LICENSE`,
        description:
          '开源 Chrome / Edge 扩展，用于在 X (Twitter) 网页端过滤评论区与时间线里的 AI 模板回复、水帖和推广引流，默认无痕隐藏，支持单条放行、本机名单与开源自建。',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a,
          },
        })),
      },
    ],
  }
  return JSON.stringify(schema).replace(/</g, '\\u003c')
}
