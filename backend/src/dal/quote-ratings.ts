import { QuoteRating } from "@monkeytype/schemas/quotes";
import * as db from "../init/db";
import { Collection } from "mongodb";
import { WithObjectId } from "../utils/misc";
import { Language } from "@monkeytype/schemas/languages";

type DBQuoteRating = WithObjectId<QuoteRating>;

// Export for use in tests
export const getQuoteRatingCollection = (): Collection<DBQuoteRating> =>
  db.collection<DBQuoteRating>("quote-rating");

export async function submit(
  quoteId: number,
  language: Language,
  rating: number,
  previousRating: number | undefined,
): Promise<void> {
  const addedRatings = previousRating === undefined ? 1 : 0;
  const addedTotal = rating - (previousRating ?? 0);

  await getQuoteRatingCollection().updateOne(
    { quoteId, language },
    [
      {
        $set: {
          ratings: { $add: [{ $ifNull: ["$ratings", 0] }, addedRatings] },
          totalRating: { $add: [{ $ifNull: ["$totalRating", 0] }, addedTotal] },
        },
      },
      {
        $set: {
          average: {
            $cond: [
              { $gt: ["$ratings", 0] },
              // not $round, it rounds halves to even
              {
                $divide: [
                  {
                    $floor: {
                      $add: [
                        {
                          $multiply: [
                            { $divide: ["$totalRating", "$ratings"] },
                            10,
                          ],
                        },
                        0.5,
                      ],
                    },
                  },
                  10,
                ],
              },
              0,
            ],
          },
        },
      },
    ],
    { upsert: true },
  );
}

export async function get(
  quoteId: number,
  language: Language,
): Promise<DBQuoteRating | null> {
  return await getQuoteRatingCollection().findOne({ quoteId, language });
}
