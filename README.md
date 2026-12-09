# cardnews-render

카드뉴스 HTML을 **GitHub Actions에서 PNG로 굽는** 렌더 전용 저장소입니다.
이 저장소는 디자인·기획을 하지 않습니다. 누가 만든 HTML이든 `cards/<세트명>/index.html`에 넣고 push하면
워크플로가 각 카드를 1080×1350 PNG로 렌더해 `cards/<세트명>/out/`에 커밋합니다.

## 쓰는 법

1. `cards/<세트명>/index.html` 을 만든다. 카드 하나 = `<section data-card> ... </section>` (1080×1350).
2. `main` 브랜치에 push 한다. (또는 Actions 탭에서 `render cards` → Run workflow)
3. Actions가 끝나면 이미지가 저장소에 커밋되어 있다. 이미지 주소는 아래 형식으로 바로 열린다.

```
https://raw.githubusercontent.com/zinania-oss/cardnews-render/main/cards/<세트명>/out/01.png
```

## 규칙

- 카드 크기는 1080×1350 고정. `.card` / `[data-card]` 요소 하나가 PNG 한 장이 된다.
- 폰트는 HTML 안에서 `@font-face` 또는 웹폰트로 불러온다. 러너에는 Noto CJK가 기본 설치되어 있다.
- 외부 이미지를 쓰면 공개 URL이어야 렌더된다(사설 인증 URL 불가).
- `out/` 폴더는 워크플로가 만든다. 손으로 고치지 않는다.
- push 커밋 메시지에 `[skip ci]`가 있으면 워크플로가 다시 돌지 않는다(렌더 커밋이 무한 반복되지 않도록).

## 구성

- `render.mjs` — puppeteer-core로 러너에 설치된 Chrome을 사용해 렌더. 브라우저를 내려받지 않는다.
- `.github/workflows/render.yml` — push/수동 실행 → 렌더 → PNG 커밋.
- `cards/_demo/` — 파이프라인 동작 확인용 예제(내용은 의미 없음).
