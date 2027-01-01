import { describe, expect, it } from "vitest";
import { AddQuoteRatingRequest } from "@monkeytype/contracts/quotes";
import * as QuoteController from "../../../src/api/controllers/quote";
import { MonkeyRequest } from "../../../src/api/types";
import * as QuoteRatingsDal from "../../../src/dal/quote-ratings";
import * as UserDal from "../../../src/dal/user";
import { createUser } from "../../__testData__/users";

describe("rating quotes", () => {
  it("counts one rating for each user", async () => {
    //GIVEN
    const { uid } = await createUser();
    const other = await createUser();
    await rate(other.uid, 101, 2);

    //WHEN
    await Promise.all(
      Array.from({ length: 20 }, async (_, i) => rate(uid, 101, (i % 5) + 1)),
    );

    //THEN
    const { quoteRatings } = await UserDal.getUser(uid, "test");
    const own = quoteRatings?.english?.["101"] as number;
    expect(await QuoteRatingsDal.get(101, "english")).toMatchObject({
      ratings: 2,
      totalRating: 2 + own,
      average: (2 + own) / 2,
    });
  });

  it("replaces the rating and keeps the user's other ratings", async () => {
    //GIVEN
    const { uid } = await createUser({
      quoteRatings: { english: { "5": 3 }, german: { "102": 1 } },
    });

    //WHEN
    const first = await rate(uid, 102, 5);
    const second = await rate(uid, 102, 2);

    //THEN
    expect(first.message).toEqual("Rating submitted");
    expect(second.message).toEqual("Rating updated");
    expect((await UserDal.getUser(uid, "test")).quoteRatings).toEqual({
      english: { "5": 3, "102": 2 },
      german: { "102": 1 },
    });
    expect(await QuoteRatingsDal.get(102, "english")).toMatchObject({
      ratings: 1,
      totalRating: 2,
      average: 2,
    });
  });

  it("rounds the average to one decimal", async () => {
    for (const rating of [5, 4, 4]) {
      await rate((await createUser()).uid, 103, rating);
    }
    expect(await QuoteRatingsDal.get(103, "english")).toMatchObject({
      average: 4.3,
    });
  });
});

async function rate(
  uid: string,
  quoteId: number,
  rating: number,
): Promise<{ message: string }> {
  return QuoteController.submitRating({
    ctx: { decodedToken: { uid, type: "Bearer", email: "" } },
    body: { quoteId, rating, language: "english" },
  } as unknown as MonkeyRequest<undefined, AddQuoteRatingRequest>);
}
