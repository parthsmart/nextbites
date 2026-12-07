import { recipes } from "../data/recipes";

export const dynamic = "force-dynamic";

export default async function SsrRecipesPage() {
  const renderedAt = new Date().toISOString();

  return (
    <main style={{ maxWidth: 960, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>NextBites Live SSR Catalog</h1>
      <p>Server-rendered at {renderedAt}</p>
      <ul>
        {recipes.map((recipe) => (
          <li key={recipe.id}>
            <strong>{recipe.title}</strong> — {recipe.category} ({recipe.prepTime})
          </li>
        ))}
      </ul>
    </main>
  );
}
