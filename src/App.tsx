import styles from './App.module.css';

export default function App() {
  return (
    <main className={styles.shell}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Editor de hojas de personajes</p>
        <h1 className={styles.title}>GuessBoard</h1>
        <p className={styles.purpose}>
          Crea tus propias hojas de personajes con fotos, nombres y un diseño
          listo para imprimir en casa. Todo el trabajo se queda en tu
          dispositivo.
        </p>
      </div>
    </main>
  );
}
