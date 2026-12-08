namespace Bideocart.Web;

public sealed record CastProfile(
    string Id, string Name, string Prompt, string Skin, string Hair, string Outfit,
    string HairStyle, bool Beard, bool BuiltIn);

public sealed record SceneActor(
    string Id,
    string Name,
    CastProfile Profile,
    string? Mood = null,
    string? Hold = null);

public sealed record SceneVisualPerson(
    string Id,
    string Name,
    string? Mood = null,
    string? Hold = null);

public sealed record SceneVisualState(
    string Place,
    string Time,
    string? Heading = null,
    string? Quote = null,
    string? Bubble = null,
    string? Bubble2 = null,
    string? Transition = null,
    string? Ambience = null,
    List<string>? Fx = null,
    List<string>? Highlight = null,
    List<SceneVisualPerson>? People = null);
