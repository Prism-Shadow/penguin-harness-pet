/** The same original artwork is used for the picker, roster and the offline stage. */
export function PenguinPreview({ size }: { size: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      style={{ display: "block", flexShrink: 0, overflow: "visible" }}
    >
      <ellipse
        data-penguin-shadow
        style={{ transformOrigin: "64px 117px" }}
        cx="64"
        cy="117"
        rx="39"
        ry="5"
        fill="#233452"
        opacity=".15"
      />
      <g data-penguin-lift>
        <g data-penguin-torso style={{ transformOrigin: "64px 94px" }}>
          <path
            fill="#243951"
            stroke="#93aec5"
            strokeWidth="1.4"
            d="M25 55C20 22 43 12 56 12l-5-5q10-1 17 5l8-4-2 6c26 5 34 25 30 45l1 22c2 25-16 33-41 33-26 0-44-10-42-33z"
          />
          <path fill="#f6fafb" d="M42 64h44c16 28 3 46-22 46S29 91 42 64Z" />
          <path fill="#dce9f1" d="M35 94q23 19 57 0-1 16-28 16-24 0-29-16" />
          <g data-penguin-face style={{ transformOrigin: "64px 62px" }}>
            <path
              fill="#f6fafb"
              d="M32 52C32 29 53 22 64 35c14-14 34-4 33 17-1 12-7 14-11 17H42c-7-5-10-10-10-17Z"
            />
            <g fill="#f69f8f" opacity=".7">
              <ellipse cx="41" cy="58" rx="6" ry="3" />
              <ellipse cx="87" cy="58" rx="6" ry="3" />
            </g>
            <g data-penguin-eyes fill="#192b3e" style={{ transformOrigin: "64px 50px" }}>
              <ellipse cx="47" cy="50" rx="4.3" ry="6" />
              <ellipse cx="81" cy="50" rx="4.3" ry="6" />
              <circle cx="48.4" cy="48" r="1.5" fill="white" />
              <circle cx="82.4" cy="48" r="1.5" fill="white" />
            </g>
            <path
              data-penguin-beak
              style={{ transformOrigin: "64px 55px" }}
              d="M56 56q8-8 16 0-8 11-16 0"
              fill="#ffae48"
              stroke="#cb7327"
              strokeWidth="1.3"
            />
          </g>
          <g fill="#294461" stroke="#1c3249" strokeWidth="2">
            <path
              data-penguin-wing="left"
              style={{ transformOrigin: "29px 72px" }}
              d="M28 65Q6 82 15 94q11 6 21-18"
            />
            <path
              data-penguin-wing="right"
              style={{ transformOrigin: "99px 72px" }}
              d="M100 65q21 17 13 29-11 6-21-18"
            />
          </g>
          <g data-penguin-scarf style={{ transformOrigin: "83px 73px" }}>
            <path d="M77 75q5 10 3 20l12-3-7-19" fill="#107a82" />
            <path d="M81 90l9-2" stroke="#73e2d3" strokeWidth="2" />
          </g>
          <path
            d="M27 62q34 14 74 0l-1 11q-36 14-72 0Z"
            fill="#18acaa"
            stroke="#126772"
            strokeWidth="1.5"
          />
          <path
            d="M33 67q30 10 62 0"
            stroke="#73e2d3"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="83" cy="73" r="5.5" fill="#ffcf69" stroke="#aa6128" strokeWidth="1.4" />
        </g>
        <g fill="#ffae48" stroke="#ba6329" strokeWidth="1.5">
          <path
            data-penguin-foot="left"
            style={{ transformOrigin: "41px 114px" }}
            d="M28 114c2-5 10-9 17-9 6 0 9 5 9 9-6 4-28 5-26 0Z"
          />
          <path
            data-penguin-foot="right"
            style={{ transformOrigin: "87px 114px" }}
            d="M100 114c-2-5-10-9-17-9-6 0-9 5-9 9 6 4 28 5 26 0Z"
          />
        </g>
      </g>
    </svg>
  );
}
