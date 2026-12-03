/**
 * A country's emergency line with each number a link that calls it: "110
 * police / 119 fire and ambulance" keeps its words, and 110 and 119 dial.
 * The numbers sit in the line like the words around them; .tap gives each
 * one its 44px target without making the row taller.
 */
export function EmergencyNumbers({ numbers }: { numbers: string }) {
  return numbers.split(/(\d+)/).map((part, index) =>
    index % 2 === 1 ? (
      <a
        key={index}
        href={`tel:${part}`}
        className="tap font-medium tabular underline underline-offset-2"
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}
