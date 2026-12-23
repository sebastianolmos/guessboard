import styles from '../App.module.css';

export function Brand() {
  return (
    <h1 className={styles.brandHeading}>
      <span className={styles.brand}>
        <svg
          className={styles.brandEmblem}
          viewBox="0 0 72 60"
          aria-hidden="true"
          focusable="false"
        >
          <g transform="rotate(12 49 29)">
            <rect x="31" y="6" width="39" height="46" rx="11" fill="#FFFFFF" />
            <rect x="34" y="9" width="33" height="40" rx="9" fill="#F64F59" />
            <ellipse cx="44" cy="29" rx="5.2" ry="6.4" fill="#FFFFFF" />
            <circle cx="45.5" cy="30" r="3" fill="#14294B" />
            <ellipse cx="57" cy="29" rx="5.2" ry="6.4" fill="#FFFFFF" />
            <circle cx="58.5" cy="30" r="3" fill="#14294B" />
          </g>
          <g transform="rotate(-12 26 31)">
            <rect x="2" y="8" width="39" height="46" rx="11" fill="#FFFFFF" />
            <rect x="5" y="11" width="33" height="40" rx="9" fill="#60CFFF" />
            <rect x="5" y="43" width="33" height="8" rx="4" fill="#1B9FE0" />
            <ellipse cx="16" cy="31" rx="5.2" ry="6.4" fill="#FFFFFF" />
            <circle cx="17.5" cy="32" r="3" fill="#14294B" />
            <ellipse cx="29" cy="31" rx="5.2" ry="6.4" fill="#FFFFFF" />
            <circle cx="30.5" cy="32" r="3" fill="#14294B" />
          </g>
        </svg>
        <span className={styles.brandWordmark}>GuessBoard</span>
      </span>
    </h1>
  );
}
